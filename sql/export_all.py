"""ดึงข้อมูลจากฐาน .56 -> ไฟล์ JSON ของเว็บรายงานสถานการณ์โรค (data/<ปี พ.ศ.>/)

ต่อเฉพาะเครื่องฐานข้อมูล .56 (ไม่ต่อฐานรายผู้ป่วย .55 ตามข้อตกลงของทีม) · ตอนนี้ใช้ --csv (ไฟล์ export) เป็นหลัก
    ผู้ป่วย:   d506_dashboard.d506_food
    ประชากร:  ref_d506.data_population_tmb_age_new (รายปี ถึงระดับตำบล) · ไม่ระบุ --pop-dsn = ไฟล์ pop/*.csv

    python3 export_all.py --csv ../input/d506_food.csv --village ../input/d506_village_w_d.csv --pop ../input/population.csv --out ../data
    python3 export_all.py --dsn "host=<DB_HOST> dbname=d506_dashboard user=<DB_USER>" --pop-dsn "host=<DB_HOST> dbname=ref_d506 user=<DB_USER>" --out ../data
    python3 export_all.py --sample --out ../data [--years 2567-2569] # ข้อมูลจำลอง (ต้องมี numpy)
    python3 export_all.py --reindex ../data                          # เขียน data/years.json ใหม่จากโฟลเดอร์ปีที่มี

รหัสผ่าน: PGPASSWORD > ~/.pgpass > ถามตอนรัน

ไฟล์ที่ได้ (ต่อปี ในโฟลเดอร์ data/<ปี พ.ศ.>/) และ data/years.json = รายการปีที่มี
    meta.json               รายชื่อโรค พื้นที่ ประชากร ค่าของตัวกรอง วันที่อัปเดต
    dz/<o|r>/<รหัสโรค>.json  ข้อมูลรายโรค (o = ตามวันและสถานที่เริ่มป่วย, r = ตามวันและสถานที่รายงาน)
    ov/ tb/ dv/ pf/         สรุปทุกโรค รายตำบล/หมู่ รายวัน ลักษณะผู้ป่วย

รูปแบบไฟล์รายโรค (เก็บแบบคอลัมน์ ตัวเลขล้วน เพื่อให้ไฟล์เล็ก)
    k   คีย์ของแถวปีนี้ เรียงจากน้อยไปมาก เก็บเป็นผลต่างจากแถวก่อนหน้า
        คีย์ = ((((สัปดาห์ * nArea + พื้นที่) * nAge + อายุ) * nPtype + ประเภทผู้ป่วย) * nNation + สัญชาติ)
    c   ผู้ป่วยปีนี้ของแต่ละแถว
    di, dv  แถวที่มีผู้เสียชีวิต (ลำดับแถว เก็บเป็นผลต่าง) และจำนวน
    hk, h   ย้อนหลัง 5 ปี ราย (สัปดาห์ * nArea + พื้นที่) · h เรียง [ปีที่แล้ว, 2, 3, 4, 5 ปีก่อน] ต่อแถว
    nk, n   ย้อนหลัง 5 ปี ระดับประเทศ ราย (สัปดาห์, อายุ, ประเภทผู้ป่วย, สัญชาติ) ใช้เมื่อกรองอายุ/สัญชาติ/ประเภทผู้ป่วย
"""
import argparse
import csv
import datetime as dt
import getpass
import glob
import json
import os
import re
import shutil
import sys
import tempfile
import time
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ONSET = "ตามวันและสถานที่เริ่มป่วย"
REPORT = "ตามวันและสถานที่รายงาน"
DATA_TYPES = [("o", ONSET), ("r", REPORT)]
UNKNOWN = "ไม่ระบุ"


def _load_en():
    """ชื่อภาษาอังกฤษของจังหวัด (2 หลัก) อำเภอ (4) ตำบล (6) จาก sql/area_names_en.csv (OCHA admin boundaries)"""
    p = os.path.join(HERE, "area_names_en.csv")
    if not os.path.exists(p):
        return {}
    return {r["code"]: r["name_en"] for r in csv.DictReader(open(p, encoding="utf-8"))}


NAME_EN = _load_en()


# ---------- ตัวช่วย ----------

def code_str(v):
    """'2203.0' -> '2203', ' 02 ' -> '02'"""
    s = str(v if v is not None else "").strip()
    if re.fullmatch(r"\d+\.0+", s):
        s = s.split(".")[0]
    return re.sub(r"\D", "", s)


def dz_code(v):
    d = code_str(v)
    return str(int(d)).zfill(2) if d else "00"


# ชื่ออำเภอที่สะกดต่างกันระหว่างข้อมูลผู้ป่วยกับไฟล์ประชากร (หลังตัดช่องว่างและขีด)
NAME_ALIAS = {"กรงปินัง": "กรงปีนัง"}


def norm_name(s, bkk=False):
    s = re.sub(r"[\s\-–.]+", "", str(s or ""))          # "สุไหงโก-ลก" = "สุไหงโกลก"
    for p in ("จังหวัด", "กิ่งอำเภอ", "อำเภอ"):
        s = s.replace(p, "")
    if bkk and s.startswith("เขต"):
        s = s[3:]
    return NAME_ALIAS.get(s, s)


def epi_week(d):
    """สัปดาห์ระบาดวิทยา อาทิตย์-เสาร์ สัปดาห์ที่ 1 คือสัปดาห์ที่มีวันที่ 1 ม.ค."""
    j = dt.date(d.year, 1, 1)
    start = j - dt.timedelta(days=(j.weekday() + 1) % 7)
    return (d - start).days // 7 + 1


def delta(xs):
    out, prev = [], 0
    for x in xs:
        out.append(x - prev)
        prev = x
    return out


def age_bins(labels):
    """แปลงชื่อกลุ่มอายุ ('0-4', '60+') เป็นช่วง เพื่อจัดกลุ่มอายุเป็นปี (ข้อมูลรายตำบล)"""
    bins = []
    for i, lb in enumerate(labels):
        m = re.fullmatch(r"\s*(\d+)\s*-\s*(\d+)\s*", lb)
        if m:
            bins.append((int(m.group(1)), int(m.group(2)), i))
            continue
        m = re.fullmatch(r"\s*(\d+)\s*\+\s*", lb)
        if m:
            bins.append((int(m.group(1)), 200, i))
    return bins


def write(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    return os.path.getsize(path)


# ---------- พื้นที่และประชากร ----------

class Areas:
    """จังหวัด/อำเภอ/เขตสุขภาพ/ชายแดน/ประชากร จากแถวประชากรรายอำเภอ (ดู load_pop)
    คีย์ของแต่ละแถว: code_chw, chw, code_amp, amp, SKR, border, age_gr, gender, pop"""

    def __init__(self, pop_rows):
        self.prov = {}                      # รหัส -> {n, z, pop}
        self.amp = {}                       # รหัส -> {n, p, pop, b, age{กลุ่ม: pop}, sex{เพศ: pop}}
        for r in pop_rows:
            c, a = code_str(r["code_chw"]).zfill(2), code_str(r["code_amp"]).zfill(4)
            p = int(float(r["pop"] or 0))
            pv = self.prov.setdefault(c, {"n": r["chw"].strip(), "z": r["SKR"].strip(), "pop": 0})
            pv["pop"] += p
            am = self.amp.setdefault(a, {"n": r["amp"].strip(), "p": c, "pop": 0, "b": r.get("border", "").strip(),
                                         "age": Counter(), "sex": Counter()})
            am["pop"] += p
            am["age"][re.sub(r"\s+", "", r["age_gr"])] += p
            am["sex"][r.get("gender", "").strip()] += p
            am.setdefault("sexage", defaultdict(Counter))[r.get("gender", "").strip()][re.sub(r"\s+", "", r["age_gr"])] += p
        self.zones = sorted({v["z"] for v in self.prov.values()}, key=lambda z: int(code_str(z) or 99))
        self.prov_by_name = {norm_name(v["n"]): c for c, v in self.prov.items()}
        self.amp_by_name = {(v["p"], norm_name(v["n"], v["p"] == "10")): a for a, v in self.amp.items()}
        self.order = sorted(self.amp)       # ลำดับพื้นที่ในไฟล์ข้อมูล (เติมพื้นที่ไม่ระบุต่อท้าย)
        self.index = {a: i for i, a in enumerate(self.order)}
        self.unmatched = Counter()
        self._cache = {}

    def resolve_prov(self, chw):
        d = code_str(chw)
        if len(d) >= 2 and d[:2] in self.prov:
            return d[:2]
        return self.prov_by_name.get(norm_name(chw))

    def resolve(self, chw, amp):
        """(จังหวัด, อำเภอ) เป็นรหัสหรือชื่อก็ได้ -> รหัสอำเภอ 4 หลัก / 'xx00' ไม่ระบุอำเภอ / '0000' ไม่ระบุจังหวัด"""
        key = (chw, amp)
        if key in self._cache:
            return self._cache[key]
        p = self.resolve_prov(chw)
        d = code_str(amp)
        a = None
        if len(d) == 4 and d in self.amp:
            a = d
        elif p and len(d) in (1, 2) and p + d.zfill(2) in self.amp:
            a = p + d.zfill(2)
        elif p:
            a = self.amp_by_name.get((p, norm_name(amp, p == "10")))
        if a is None:
            a = (p or "00") + "00"
            # "ไม่ระบุ"/"ไม่ทราบ" คือไม่ระบุอำเภอจริง ไม่ต้องเตือน
            if str(amp or "").strip() and not re.search(r"ไม่ระบุ|ไม่ทราบ|unknown", str(amp), re.I):
                self.unmatched[(str(chw), str(amp))] += 1
        self._cache[key] = a
        return a

    def idx(self, code):
        i = self.index.get(code)
        if i is None:
            i = self.index[code] = len(self.order)
            self.order.append(code)
        return i

    def meta(self, ages):
        borders = sorted({v["b"] for v in self.amp.values() if v["b"]}, key=lambda b: (b != "ไม่ติดชายแดน", b))
        amps = []
        for a in self.order:
            v = self.amp.get(a)
            if v:
                amps.append({"c": a, "n": v["n"], "ne": NAME_EN.get(a, v["n"]), "p": v["p"], "pop": v["pop"],
                             "b": borders.index(v["b"]) if v["b"] in borders else -1,
                             "pa": [v["age"].get(re.sub(r"\s+", "", g), 0) for g in ages]})
            else:
                p = a[:2]
                amps.append({"c": a, "n": "ไม่ระบุอำเภอ" if p != "00" else "ไม่ระบุจังหวัด",
                             "ne": "Unknown district" if p != "00" else "Unknown province", "p": p,
                             "pop": 0, "b": -1, "pa": [0] * len(ages), "x": 1})
        sex_names = sorted({s for v in self.amp.values() for s in v["sexage"]})
        provs = []
        for c, v in sorted(self.prov.items()):
            ps = {sx: [sum(a["sexage"].get(sx, {}).get(re.sub(r"\s+", "", g), 0) for a in self.amp.values() if a["p"] == c) for g in ages]
                  for sx in sex_names}
            provs.append({"c": c, "n": v["n"], "ne": NAME_EN.get(c, v["n"]), "z": self.zones.index(v["z"]), "pop": v["pop"], "ps": ps})
        if any(a["p"] == "00" for a in amps):
            provs.append({"c": "00", "n": "ไม่ระบุจังหวัด", "ne": "Unknown province", "z": -1, "pop": 0, "x": 1})
        return {"zones": self.zones, "prov": provs, "amp": amps, "border": borders}


# ---------- แหล่งข้อมูล: ฐานข้อมูล ----------

class DbSource:
    is_sample = False

    def __init__(self, conn, table):
        self.conn, self.t = conn, table

    def _q(self, sql, args=()):
        cur = self.conn.cursor()
        cur.execute(sql, args)
        rows = cur.fetchall()
        cur.close()
        return rows

    def diseases(self):
        return self._q(f"""
            SELECT ltrim(trim(epidem_report_group_code), '0'), max(disease), max(disease_th), max(disease_gr)
            FROM {self.t} WHERE data_type IN (%s, %s) GROUP BY 1""", (ONSET, REPORT))

    def dims(self):
        w = f"FROM {self.t} WHERE data_type IN (%s, %s)"
        a = (ONSET, REPORT)
        return {
            "age": [r[0] for r in self._q(f"SELECT DISTINCT age_group {w}", a)],
            "ptype": [r[0] for r in self._q(f"SELECT DISTINCT patient_type {w}", a)],
            "nation": [r[0] for r in self._q(f"SELECT nation, count(*) {w} GROUP BY 1 ORDER BY 2 DESC", a)],
            "areas": self._q(f"SELECT chw, amp, count(*) {w} GROUP BY 1, 2", a),
        }

    def rows(self, dk, year=None):
        data_type = dict(DATA_TYPES)[dk]
        cur = self.conn.cursor(name=f"d506_food_{int(time.time())}")   # server-side cursor ไม่โหลดทั้งตารางเข้าหน่วยความจำ
        cur.itersize = 50000
        cur.execute(f"""
            SELECT week_onset, ltrim(trim(epidem_report_group_code), '0') AS code, chw, amp,
                   age_group, patient_type, nation,
                   sum(this_year), sum(last_year), sum(last_2year), sum(last_3year), sum(last_4year), sum(last_5year),
                   sum(death_this_year)
            FROM {self.t}
            WHERE data_type = %s
            GROUP BY 1, 2, 3, 4, 5, 6, 7
            ORDER BY 2""", (data_type,))
        for r in cur:
            yield r
        cur.close()


# ---------- แหล่งข้อมูล: ไฟล์ CSV ที่ export จาก d506_food ----------

def open_text(path):
    """เปิดไฟล์ CSV (รองรับ .gz) · utf-8 มี/ไม่มี BOM"""
    if path.endswith(".gz"):
        import gzip
        return gzip.open(path, "rt", encoding="utf-8-sig", newline="")
    return open(path, encoding="utf-8-sig", newline="")


TABLEAU_HELPER = "เลือกทุกครั้ง"


class CsvSource:
    """อ่านไฟล์ CSV ที่ export จากตาราง d506_food (คอลัมน์เหมือนตาราง ใช้เฉพาะที่ต้องใช้)
    แยกแถวลงไฟล์ชั่วคราวตามแบบการนับ x รหัสโรคก่อน จึงไม่ต้องโหลดทั้งไฟล์เข้าหน่วยความจำ"""
    is_sample = False
    NEED = ["week_onset", "epidem_report_group_code", "chw", "amp", "age_group", "patient_type", "nation",
            "this_year", "last_year", "last_2year", "last_3year", "last_4year", "last_5year", "death_this_year", "data_type"]

    def __init__(self, path, age_map=None):
        self.path = path
        self.age_map = age_map or {}
        self.tmp = tempfile.mkdtemp(prefix="dds_csv_")
        self.files = defaultdict(dict)            # dk -> code -> path
        self.names, ages, ptypes, nations, areas = {}, set(), set(), Counter(), Counter()
        dk_of = {label: dk for dk, label in DATA_TYPES}
        writers, handles = {}, []
        n = 0
        with open_text(path) as f:
            rd = csv.DictReader(f)
            miss = [c for c in self.NEED if c not in (rd.fieldnames or [])]
            if miss:
                sys.exit(f"ไฟล์ {os.path.basename(path)} ขาดคอลัมน์: {', '.join(miss)}")
            for r in rd:
                dk = dk_of.get((r["data_type"] or "").strip())
                if not dk:                        # แถวช่วยของ Tableau ("เลือกทุกครั้งเพื่อแสดงอัตราป่วย") ฯลฯ
                    continue
                if not code_str(r["week_onset"]) or any(TABLEAU_HELPER in (r[c] or "") for c in ("nation", "patient_type", "age_group")):
                    continue                      # แถวช่วยของ Tableau ที่ปนอยู่ในทั้งสองแบบการนับ
                if r["age_group"] in self.age_map:
                    r["age_group"] = self.age_map[r["age_group"]]
                code = dz_code(r["epidem_report_group_code"])
                key = (dk, code)
                w = writers.get(key)
                if w is None:
                    fp = os.path.join(self.tmp, f"{dk}_{code}.csv")
                    h = open(fp, "w", encoding="utf-8", newline="")
                    handles.append(h)
                    w = writers[key] = csv.writer(h)
                    self.files[dk][code] = fp
                w.writerow([r[c] for c in self.NEED[:-1]])
                if code not in self.names:
                    self.names[code] = (r.get("disease") or "", r.get("disease_th") or "", r.get("disease_gr") or "")
                ages.add(r["age_group"]); ptypes.add(r["patient_type"]); nations[r["nation"]] += 1
                areas[(r["chw"], r["amp"])] += 1
                n += 1
        for h in handles:
            h.close()
        if not n:
            sys.exit(f"ไม่พบแถวข้อมูลใน {os.path.basename(path)} (ตรวจคอลัมน์ data_type)")
        self._dims = {"age": sorted(ages), "ptype": sorted(ptypes), "nation": [v for v, _ in nations.most_common()],
                      "areas": [(c, a, k) for (c, a), k in areas.items()]}
        print(f"อ่าน {os.path.basename(path)}: {n:,} แถว {len(self.names)} โรค")

    def diseases(self):
        return [(c, en, th, g) for c, (en, th, g) in self.names.items()]

    def dims(self):
        return self._dims

    def rows(self, dk, year=None):
        num = lambda v: float(v) if v not in ("", None) else 0.0
        for code in sorted(self.files[dk], key=lambda c: int(c) if c.isdigit() else 0):
            with open(self.files[dk][code], encoding="utf-8", newline="") as f:
                for r in csv.reader(f):
                    yield (r[0], r[1], r[2], r[3], r[4], r[5], r[6], *(num(x) for x in r[7:14]))

    # ข้อมูลรายตำบล/เพศ จากไฟล์ d506_village_w_d (ถ้ามี)
    village = None

    def tambon_rows(self, year=None):
        return self.village.tambon_rows(year)

    def profile_rows(self, year=None):
        return self.village.profile_rows(year)

    def close(self):
        shutil.rmtree(self.tmp, ignore_errors=True)
        if self.village:
            self.village.close()


class VillageCsv:
    """ไฟล์ CSV จากตาราง d506_village_w_d (ระดับตำบล หมู่ 1–29 เป็นคอลัมน์ มีเพศ ไม่มีรหัสโรค)
    -> แถวรายตำบล/หมู่ (export_tambon) และ เพศ × อายุ (export_profile) · นับตามวันเริ่มป่วยเท่านั้น"""
    has_delay = False                             # ไม่มีระยะเวลาเริ่มป่วย->รักษา/รายงาน และประเภทสถานพยาบาล

    def __init__(self, path, name2code, year):
        self.tmp = tempfile.mkdtemp(prefix="dds_village_")
        self.files = {}
        self.prof = defaultdict(lambda: [0, 0])      # (code, chw, sex, age) -> [ตาย, ผู้ป่วย]
        unmatched, writers, handles, n = Counter(), {}, [], 0
        with open_text(path) as f:
            rd = csv.DictReader(f)
            need = ["disease", "age_group", "gender_name", "year_onset", "week_onset", "patient_type", "nation",
                    "chw_code", "code4amp", "code4tmb", "this_year", "death"]
            miss = [c for c in need if c not in (rd.fieldnames or [])]
            if miss:
                sys.exit(f"ไฟล์ {os.path.basename(path)} ขาดคอลัมน์: {', '.join(miss)}")
            moo_cols = [(int(re.sub(r"\D", "", c)), c) for c in rd.fieldnames if c.startswith("หมู่") and re.search(r"\d", c)]
            if "ไม่ระบุ" in rd.fieldnames:
                moo_cols.append((0, "ไม่ระบุ"))
            num = lambda v: float(v) if v not in ("", None) else 0.0
            for r in rd:
                if code_str(r["year_onset"]) and int(code_str(r["year_onset"])) not in (year, year + 543):
                    continue
                code = name2code.get((r["disease"] or "").strip())
                if not code:
                    unmatched[(r["disease"] or "").strip()] += num(r["this_year"])
                    continue
                c_tot, d = num(r["this_year"]), num(r["death"])
                moos = [(m, num(r[c])) for m, c in moo_cols if num(r[c]) > 0]
                rows = [(m, v, 0.0) for m, v in moos]
                if d:                                # ผู้เสียชีวิตไม่แยกหมู่: มีหมู่เดียวใส่หมู่นั้น ไม่งั้นใส่ "ไม่ระบุหมู่"
                    if len(rows) == 1:
                        rows[0] = (rows[0][0], rows[0][1], d)
                    else:
                        rows.append((0, 0.0, d))
                w = writers.get(code)
                if w is None:
                    fp = os.path.join(self.tmp, f"{code}.csv")
                    h = open(fp, "w", encoding="utf-8", newline="")
                    handles.append(h)
                    w = writers[code] = csv.writer(h)
                    self.files[code] = fp
                for m, v, dd in rows:
                    w.writerow([r["week_onset"], code, r["chw_code"], r["code4amp"], r["code4tmb"], m, r["gender_name"],
                                r["age_group"], r["nation"], r["patient_type"], v, dd])
                k = (code, code_str(r["chw_code"]).zfill(2), Dims.key(r["gender_name"]), r["age_group"])
                self.prof[k][0] += d
                self.prof[k][1] += c_tot
                n += 1
        for h in handles:
            h.close()
        if unmatched:
            print(f"คำเตือน: ชื่อโรคใน {os.path.basename(path)} จับคู่รหัสไม่ได้ (ข้าม): {dict(unmatched.most_common(5))}")
        print(f"อ่าน {os.path.basename(path)}: {n:,} แถว {len(self.files)} โรค")

    def tambon_rows(self, year=None):
        for code in sorted(self.files, key=lambda c: int(c) if c.isdigit() else 0):
            with open(self.files[code], encoding="utf-8", newline="") as f:
                for r in csv.reader(f):
                    yield (r[0], r[1], r[2], r[3], r[4], int(r[5]), r[6], r[7], r[8], r[9], float(r[10]), float(r[11]))

    def profile_rows(self, year=None):
        for (code, chw, sex, age), (d, c) in self.prof.items():
            yield (code, chw, sex, age, UNKNOWN, None, None, d, c)

    def close(self):
        shutil.rmtree(self.tmp, ignore_errors=True)


# ---------- สร้างไฟล์รายโรค ----------

def pop_ages(areas):
    """กลุ่มอายุตามข้อมูลประชากร เรียงจากน้อยไปมาก"""
    out = []
    for v in areas.amp.values():
        for g in v["age"]:
            if g not in out:
                out.append(g)
    # "<1" มาก่อน "1-4" · กลุ่มที่ไม่มีตัวเลข (ไม่ระบุ) ไว้ท้าย
    out.sort(key=lambda g: -1 if g.startswith("<") else int(re.match(r"\d+", g).group()) if re.match(r"\d+", g) else 999)
    return out


class Dims:
    def __init__(self, raw, areas):
        def clean(vals, prefer=()):
            vs = [str(v).strip() if v is not None and str(v).strip() else UNKNOWN for v in vals]
            uniq = list(dict.fromkeys(vs))
            pref = [p for p in prefer if p in uniq]
            rest = [v for v in uniq if v not in pref]
            # 'ไม่ระบุ' ไว้ท้ายเสมอ
            rest.sort(key=lambda v: (v == UNKNOWN, v))
            return pref + rest
        self.age = clean(raw["age"], pop_ages(areas))
        self.ptype = clean(raw["ptype"], ("OPD", "IPD"))
        self.nation = clean(raw["nation"], [v for v in raw["nation"] if v and "ไทย" == str(v).strip()])
        self.ai = {v: i for i, v in enumerate(self.age)}
        self.pi = {v: i for i, v in enumerate(self.ptype)}
        self.ni = {v: i for i, v in enumerate(self.nation)}

    @staticmethod
    def key(v):
        s = str(v).strip() if v is not None else ""
        return s or UNKNOWN


def med_n(vals, nh):
    """ค่ามัธยฐานของ nh ปีล่าสุด (vals เรียง [ปีที่แล้ว, 2, 3, 4, 5 ปีก่อน]) · ไม่มีปีย้อนหลัง = 0"""
    v = sorted(vals[:nh])
    if not v:
        return 0
    m = len(v) // 2
    return v[m] if len(v) % 2 else (v[m - 1] + v[m]) / 2


def build_disease(rows, areas, dims, nA, nh=5):
    nG, nP, nN = len(dims.age), len(dims.ptype), len(dims.nation)
    cur, hist, hnat = {}, {}, {}
    ovp = defaultdict(lambda: [[0] * 54 for _ in range(7)])   # จังหวัด -> [ผู้ป่วย, ตาย, y1..y5] รายสัปดาห์
    ova = defaultdict(lambda: [[0] * 54 for _ in range(6)])   # อำเภอ -> [ผู้ป่วย, y1..y5] รายสัปดาห์
    tot_c = tot_d = 0
    wmax = 0
    for wk, _code, chw, amp, age, pt, nat, c0, y1, y2, y3, y4, y5, d0 in rows:
        w = code_str(wk)
        if not w or not 1 <= int(w) <= 53:
            continue
        w = int(w)
        ai = areas.index[areas.resolve(chw, amp)]
        g = dims.ai[Dims.key(age)]
        p = dims.pi[Dims.key(pt)]
        n = dims.ni[Dims.key(nat)]
        c0, d0 = int(c0 or 0), int(d0 or 0)
        ov = ovp[areas.order[ai][:2]]
        ov[0][w] += c0
        ov[1][w] += d0
        oa = ova[areas.order[ai]]
        oa[0][w] += c0
        if c0 or d0:
            k = (((w * nA + ai) * nG + g) * nP + p) * nN + n
            v = cur.get(k)
            if v is None:
                cur[k] = [c0, d0]
            else:
                v[0] += c0
                v[1] += d0
            tot_c += c0
            tot_d += d0
            if c0 and w > wmax:
                wmax = w
        ys = (int(y1 or 0), int(y2 or 0), int(y3 or 0), int(y4 or 0), int(y5 or 0))
        for i in range(5):
            ov[2 + i][w] += ys[i]
            oa[1 + i][w] += ys[i]
        if any(ys):
            for store, k in ((hist, w * nA + ai), (hnat, ((w * nG + g) * nP + p) * nN + n)):
                v = store.get(k)
                if v is None:
                    store[k] = list(ys)
                else:
                    for i in range(5):
                        v[i] += ys[i]
    keys = sorted(cur)
    di, dv = [], []
    for i, k in enumerate(keys):
        if cur[k][1]:
            di.append(i)
            dv.append(cur[k][1])
    hk = sorted(hist)
    nk = sorted(hnat)
    payload = {
        "k": delta(keys), "c": [cur[k][0] for k in keys], "di": delta(di), "dv": dv,
        "hk": delta(hk), "h": [x for k in hk for x in hist[k]],
        "nk": delta(nk), "n": [x for k in nk for x in hnat[k]],
    }
    hy = [sum(hist[k][i] for k in hk) for i in range(5)]
    # อำเภอ: ผู้ป่วยปีนี้ + ค่ามัธยฐาน 5 ปี รายสัปดาห์ (ตาราง "ผู้ป่วยรายจังหวัด แยกรายโรค" แบบกดย่อย)
    amp_out = {}
    for a, arr in ova.items():
        if any(arr[0]) or any(any(y) for y in arr[1:]):
            amp_out[a] = [arr[0], [med_n([y[w] for y in arr[1:]], nh) for w in range(54)]]
    return payload, tot_c, tot_d, wmax, hy, ovp, amp_out


def write_overview(out, dk, ov_all, areas, nh=5):
    """สรุปรายสัปดาห์ทุกโรคต่อพื้นที่ (หน้าภาพรวมทุกโรค) -> ov/<dk>/<TH|z<เขต>|จังหวัด>.json
    แต่ละโรค: [ผู้ป่วยปีนี้, ผู้เสียชีวิตปีนี้, ปีที่แล้ว, 2..5 ปีก่อน] แต่ละชุดยาว 54 (ช่อง 0 ไม่ใช้)"""
    zone_of = {c: areas.zones.index(v["z"]) for c, v in areas.prov.items()}
    groups = defaultdict(list)                     # ชื่อไฟล์ -> จังหวัดที่รวม
    for p in {p for ov in ov_all.values() for p in ov}:
        groups["TH"].append(p)
        if p in zone_of:
            groups[f"z{zone_of[p]}"].append(p)
            groups[p].append(p)
    size = 0
    for name, provs in groups.items():
        dz = {}
        for code, ov in ov_all.items():
            acc = [[0] * 54 for _ in range(7)]
            for p in provs:
                if p in ov:
                    for i in range(7):
                        a, b = acc[i], ov[p][i]
                        for w in range(54):
                            a[w] += b[w]
            if any(any(x) for x in acc):
                dz[code] = acc
        size += write(os.path.join(out, "ov", dk, f"{name}.json"), dz)
    # จังหวัด x โรค (ปีนี้ + ค่ามัธยฐาน 5 ปี รายสัปดาห์) สำหรับตาราง "ผู้ป่วยรายจังหวัด แยกรายโรค"
    prov = defaultdict(dict)
    for code, ov in ov_all.items():
        for p, a in ov.items():
            if p not in zone_of or not any(a[0]) and not any(any(y) for y in a[2:]):
                continue
            med = [med_n([y[w] for y in a[2:]], nh) for w in range(54)]
            prov[p][code] = [a[0], med]
    size += write(os.path.join(out, "ov", dk, "_prov.json"), prov)
    return size


def group_by_code(rows):
    """แถวเรียงตามรหัสโรคแล้ว -> (รหัส, แถวของโรคนั้น) ทีละโรค"""
    code, buf = None, []
    for r in rows:
        c = dz_code(r[1])
        if c != code and buf:
            yield code, buf
            buf = []
        code = c
        buf.append(r)
    if buf:
        yield code, buf


# ---------- ข้อมูลรายตำบล ----------

def parse_day(v, year):
    """วันที่เริ่มป่วย (date / 'YYYY-MM-DD') -> (สัปดาห์, วันที่ของปี) · ถ้าเป็นเลขสัปดาห์ -> (สัปดาห์, None)"""
    if isinstance(v, dt.datetime):
        v = v.date()
    if isinstance(v, dt.date):
        d = v
    else:
        t = str(v or "").strip()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}.*", t):
            d = dt.date(int(t[:4]), int(t[5:7]), int(t[8:10]))
        else:
            w = code_str(t)
            return (int(w), None) if w else (None, None)
    if d.year != year:
        return None, None
    return epi_week(d), d.timetuple().tm_yday


def area_keys(prov, zone_of):
    """จังหวัด -> ไฟล์สรุปที่ต้องนับรวม: ทั้งประเทศ, เขต, จังหวัด"""
    ks = ["TH"]
    if prov in zone_of:
        ks += [f"z{zone_of[prov]}", prov]
    return ks


def export_tambon(src, out, dims, areas, tambon_names, wcap, year, with_tambon=True):
    """แถว: (วันเริ่มป่วย, รหัสโรค, จังหวัด, อำเภอ, ตำบล, หมู่, เพศ, อายุ, สัญชาติ, ประเภทผู้ป่วย, ผู้ป่วย, เสียชีวิต)
    วันเริ่มป่วยเป็นวันที่ (ได้ทั้งรายวันและรายสัปดาห์) หรือเลขสัปดาห์ก็ได้ (ไม่มีข้อมูลรายวัน)
    จังหวัด/อำเภอ/ตำบล เป็นรหัสแยกส่วน (2+2+2) หรือรหัสเต็มก็ได้"""
    zone_of = {c: areas.zones.index(v["z"]) for c, v in areas.prov.items()}
    daily = defaultdict(lambda: defaultdict(lambda: [0] * 367))     # พื้นที่ -> โรค -> [วันที่ของปี]
    dmax = 0
    bins = age_bins(dims.age)
    gender, nation, ptype = [], list(dims.nation), list(dims.ptype)

    def enc(lst, v):
        v = Dims.key(v)
        if v not in lst:
            lst.append(v)
        return lst.index(v)

    def age_idx(v):
        s = Dims.key(v)
        if s in dims.ai:
            return dims.ai[s]
        try:
            y = float(s)
        except ValueError:
            return enc(dims.age, s)
        for lo, hi, i in bins:
            if lo <= y <= hi:
                return i
        return enc(dims.age, UNKNOWN)

    index = defaultdict(dict)
    nrows = 0
    wmax = 0
    by_code = defaultdict(lambda: defaultdict(lambda: defaultdict(lambda: [0, 0])))
    code_prev = None

    def flush(code):
        nonlocal nrows
        cells_by_chw = by_code.pop(code, {})
        if not with_tambon:                       # ปีเก่า: เก็บแค่รายวัน ไม่เขียนไฟล์รายตำบล
            return
        for chw, cells in cells_by_chw.items():
            tl = sorted({k[1] for k in cells})
            ti = {t: i for i, t in enumerate(tl)}
            keys = sorted(cells, key=lambda k: (k[0], ti[k[1]], k[2]))
            cols = {x: [] for x in ("w", "t", "m", "g", "a", "n", "p", "c", "d")}
            tot = 0
            for k in keys:
                w, t, m, g, a, n, p = k
                c, d = cells[k]
                for x, v in zip(cols, (w, ti[t], m, g, a, n, p, c, d)):
                    cols[x].append(v)
                tot += c
            nrows += len(keys)
            write(os.path.join(out, "tb", code, f"{chw}.json"),
                  {"tl": tl, "tn": [tambon_names.get(t, "ไม่ระบุตำบล") for t in tl],
                   "tne": [NAME_EN.get(t) or (tambon_names.get(t) if t in tambon_names else "Unknown subdistrict") for t in tl], **cols})
            index[code][chw] = tot

    for r in src.tambon_rows(year):
        wk, code, chw, amp, tmb, moo, sex, age, nat, pt, c, d = r[:12]
        code = dz_code(code)
        if code_prev is not None and code != code_prev:
            flush(code_prev)
        code_prev = code
        w, doy = parse_day(wk, year)
        if not w or not 1 <= w <= min(53, wcap):
            continue
        p, a_, t_ = code_str(chw), code_str(amp), code_str(tmb)
        if len(t_) == 6:
            t = t_
        else:
            pc = p[:2].zfill(2) if p else "00"
            ac = a_[-2:].zfill(2) if a_ else "00"
            t = pc + ac + (t_[-2:].zfill(2) if t_ else "00")
        if t[:4] not in areas.amp:
            t = t[:2] + "0000"
        elif t not in tambon_names:
            t = t[:4] + "00"                    # รหัสตำบลที่ไม่มีในทะเบียน (เช่น 130320) = ไม่ระบุตำบล
        if t[:2] not in areas.prov:
            continue
        m = int(code_str(moo) or 0)
        m = m if 0 < m < 100 else 0
        k = (w, t, m, enc(gender, sex), age_idx(age), enc(nation, nat), enc(ptype, pt))
        v = by_code[code][t[:2]][k]
        v[0] += int(c or 0)
        v[1] += int(d or 0)
        wmax = max(wmax, w)
        if doy:
            for ak in area_keys(t[:2], zone_of):
                daily[ak][code][doy] += int(c or 0)
            dmax = max(dmax, doy)
    if code_prev is not None:
        flush(code_prev)
    if with_tambon:
        write(os.path.join(out, "tb", "index.json"), {
            "dims": {"gender": gender, "nation": nation, "ptype": ptype, "age": dims.age},
            "files": index, "week_max": wmax,
        })
    # รายวันต่อพื้นที่ (ทุกโรคในไฟล์เดียว) -> dv/<TH|z<เขต>|จังหวัด>.json
    for ak, dz in daily.items():
        write(os.path.join(out, "dv", f"{ak}.json"), {"n": dmax, "dz": {c: v[:dmax + 1] for c, v in dz.items()}})
    if daily:
        print(f"ข้อมูลรายวัน {len(daily)} พื้นที่ ถึงวันที่ {dmax} ของปี")
    print(f"ข้อมูลรายตำบล {nrows:,} แถว {sum(len(v) for v in index.values()):,} ไฟล์")
    return {"tambon": with_tambon, "daily": dmax}


DELAY_BINS = [(0, 0), (1, 1), (2, 2), (3, 3), (4, 7), (8, 14), (15, 9999)]
DELAY_LABELS = ["วันเดียวกัน", "1 วัน", "2 วัน", "3 วัน", "4–7 วัน", "8–14 วัน", "15 วันขึ้นไป"]


def export_profile(src, out, dims, areas, year):
    """ลักษณะผู้ป่วยและการเข้าถึงบริการ (ปีนี้ทั้งปี) -> pf/<TH|z<เขต>|จังหวัด>.json
    แถว: (รหัสโรค, จังหวัด, เพศ, อายุ, ประเภทสถานพยาบาล, วันเริ่มป่วย->รักษา, วันเริ่มป่วย->รายงาน, เสียชีวิต, ผู้ป่วย)"""
    zone_of = {c: areas.zones.index(v["z"]) for c, v in areas.prov.items()}
    bins = age_bins(dims.age)
    nG, nB = len(dims.age), len(DELAY_BINS)
    sexes, hosps = [], []

    def enc(lst, v):
        v = Dims.key(v)
        if v not in lst:
            lst.append(v)
        return lst.index(v)

    def age_i(v):
        try:
            y = float(v)
        except (TypeError, ValueError):
            return dims.ai.get(Dims.key(v), -1)
        for lo, hi, i in bins:
            if lo <= y <= hi:
                return i
        return -1

    def delay_i(v):
        try:
            x = int(float(v))
        except (TypeError, ValueError):
            return nB                                   # ไม่ทราบ
        if x < 0:
            return nB
        for i, (lo, hi) in enumerate(DELAY_BINS):
            if lo <= x <= hi:
                return i
        return nB

    acc = defaultdict(lambda: defaultdict(lambda: {"pyr": defaultdict(lambda: [0] * nG), "hosp": defaultdict(int),
                                                   "dt": [0] * (nB + 1), "dr": [0] * (nB + 1), "dead": 0, "n": 0}))
    n = 0
    for code, chw, sex, age, hosp, d_treat, d_rep, dead, c in src.profile_rows(year):
        p = code_str(chw)[:2].zfill(2)
        if p not in areas.prov:
            continue
        c = int(c or 0)
        code = dz_code(code)
        si, ai, hi_ = enc(sexes, sex), age_i(age), enc(hosps, hosp)
        ti, ri = delay_i(d_treat), delay_i(d_rep)
        for ak in area_keys(p, zone_of):
            x = acc[ak][code]
            if ai >= 0:
                x["pyr"][si][ai] += c
            x["hosp"][hi_] += c
            x["dt"][ti] += c
            x["dr"][ri] += c
            x["dead"] += int(dead or 0)
            x["n"] += c
        n += 1
    for ak, dz in acc.items():
        write(os.path.join(out, "pf", f"{ak}.json"), {c: {
            "pyr": {str(si): v for si, v in x["pyr"].items()}, "hosp": {str(k): v for k, v in x["hosp"].items()},
            "dt": x["dt"], "dr": x["dr"], "dead": x["dead"], "n": x["n"]} for c, x in dz.items()})
    print(f"ลักษณะผู้ป่วย {n:,} แถว {len(acc)} พื้นที่")
    return {"sex": sexes, "hosp": hosps, "delay": DELAY_LABELS + ["ไม่ทราบ"]}


# ---------- ประชากร ----------

def find_pop():
    # เฉพาะไฟล์ประชากรรายอำเภอ × อายุ × เพศ ("pop - 2568.csv") ไม่ใช่ไฟล์สรุปอื่นในโฟลเดอร์เดียวกัน
    files = sorted(glob.glob(os.path.join(HERE, "..", "pop", "pop - *.csv")))
    return files[-1] if files else None


_POP_CACHE = {}


def load_pop(args, year):
    """แถวประชากรรายอำเภอสำหรับปี ค.ศ. year -> (แถว, ปีของข้อมูลประชากร พ.ศ., คำอธิบาย)
    --pop-dsn: ตาราง data_population_all ใช้ปีตรงกัน ถ้ายังไม่มีปีนั้นใช้ปีล่าสุดที่มี (เช่น 2569 ใช้ 2568)
    ไม่ระบุ: ไฟล์ pop/*.csv"""
    be = year + 543
    if args.pop_dsn and not args.sample and _POP_CACHE.get("conn") is not False:
        if "conn" not in _POP_CACHE:
            try:
                _POP_CACHE["conn"] = connect(args.pop_dsn, "PGPASSWORD", "ฐานประชากร")
            except SystemExit as e:                     # ต่อฐานประชากรไม่ได้ ใช้ไฟล์ CSV แทน ไม่ให้ทั้งเว็บไม่อัปเดต
                print(f"คำเตือน: {e} · ใช้ไฟล์ประชากร CSV แทน")
                _POP_CACHE["conn"] = False
                return load_pop(args, year)
            cur = _POP_CACHE["conn"].cursor()
            try:
                cur.execute(f"SELECT DISTINCT year_pop FROM {args.pop_table}")
                _POP_CACHE["years"] = sorted(int(r[0]) for r in cur.fetchall() if r[0] is not None)
            except Exception as e:
                print(f"คำเตือน: อ่านตารางประชากร {args.pop_table} ไม่ได้ ({str(e).strip().splitlines()[0]}) · ใช้ไฟล์ประชากร CSV แทน")
                _POP_CACHE["conn"] = False
                return load_pop(args, year)
            cur.close()
        ys = [y for y in _POP_CACHE["years"] if y <= be] or _POP_CACHE["years"][:1]
        py = ys[-1]
        if py not in _POP_CACHE:
            cur = _POP_CACHE["conn"].cursor()
            try:                                        # ตารางระดับตำบล: รวมเป็นรายอำเภอ (เว็บใช้ระดับอำเภอ)
                cur.execute(f"""SELECT code_chw, chw, code_amp, amp, "SKR", border, age_gr, gender, sum(pop)
                                FROM {args.pop_table} WHERE year_pop::text = %s GROUP BY 1, 2, 3, 4, 5, 6, 7, 8""", (str(py),))
            except Exception as e:
                print(f"คำเตือน: อ่านตารางประชากร {args.pop_table} ไม่ได้ ({str(e).strip().splitlines()[0]}) · ใช้ไฟล์ประชากร CSV แทน")
                _POP_CACHE["conn"].rollback()
                _POP_CACHE["conn"] = False
                return load_pop(args, year)
            rows = []
            for c, cn, a, an, z, b, g, sx, p in cur.fetchall():
                g = re.sub(r"\s+|ปี", "", g or "")
                g = POP_AGE_MAP.get(g, g)
                rows.append({"code_chw": str(c), "chw": cn, "code_amp": str(a), "amp": an, "SKR": z or "", "border": b or "",
                             "age_gr": g, "gender": sx or "", "pop": p})
            cur.close()
            _POP_CACHE[py] = rows
        return _POP_CACHE[py], py, f"ตารางประชากรปี {py}"
    path = args.pop or find_pop()
    if not path:
        sys.exit("ไม่พบไฟล์ประชากรใน pop/")
    with open_text(path) as f:
        rows = list(csv.DictReader(f))
    if rows and "year_pop" in rows[0]:
        # ไฟล์ที่ export จาก data_population_tmb_age_new: มีหลายปี -> ใช้ปีตรงกัน ไม่มีใช้ปีล่าสุดที่ไม่เกินปีนั้น
        ys = sorted({int(float(r["year_pop"])) for r in rows if r.get("year_pop")})
        py = ([y for y in ys if y <= be] or ys[:1])[-1]
        out = []
        for r in rows:
            if int(float(r["year_pop"] or 0)) != py:
                continue
            g = re.sub(r"\s+|ปี", "", r.get("age_gr") or "")
            out.append({**r, "age_gr": POP_AGE_MAP.get(g, g), "SKR": r.get("SKR") or r.get("skr") or ""})
        return out, py, f"{os.path.basename(path)} (ปี {py})"
    m = re.search(r"(25\d\d)", os.path.basename(path))
    return rows, int(m.group(1)) if m else None, os.path.basename(path)


# กลุ่มอายุในตารางประชากรที่ละเอียดกว่าข้อมูลผู้ป่วย: บางปีแยก 70+ -> รวมเป็น 60+
# (<1 และ 1-4 คงไว้ ข้อมูลผู้ป่วยแยกเหมือนกัน · ถ้าประชากรเป็น 0-4 ฝั่งผู้ป่วยจะรวมให้เอง)
POP_AGE_MAP = {"70+": "60+"}


# ---------- สร้างข้อมูล 1 ปี ----------

def export_year(src, out, year, today, args, names_all, pop):
    pop_rows, pop_year, pop_label = pop
    areas = Areas(pop_rows)
    print(f"\n######## ปี {year + 543} · ประชากร {sum(v['pop'] for v in areas.amp.values()):,} คน จาก {pop_label}")
    raw = src.dims()
    dims = Dims(raw, areas)
    for row in raw["areas"]:
        areas.idx(areas.resolve(row[0], row[1]))
    for p in sorted(areas.prov):                 # ไม่ระบุอำเภอ/จังหวัด เตรียมไว้ก่อน (จำนวนพื้นที่ต้องคงที่)
        areas.idx(p + "00")
    areas.idx("0000")
    nA = len(areas.order)
    ok = getattr(src, "year_ok", lambda y: True)
    hist_years = [year - k + 543 for k in range(1, 6) if ok(year - k)]
    nh = len(hist_years)
    if nh < 5:
        print(f"ค่ามัธยฐานจาก {nh} ปี ({', '.join(map(str, sorted(hist_years))) or 'ไม่มี'}) เพราะไม่มีข้อมูลปีก่อนหน้านั้น")

    dz_meta = defaultdict(dict)
    week_max = 0
    grand = 0
    for dk, label in DATA_TYPES:
        n_files = 0
        size = 0
        ov_all = {}
        amp_files = defaultdict(lambda: defaultdict(dict))      # จังหวัด -> อำเภอ -> โรค -> [ปีนี้, มัธยฐาน]
        for code, rows in group_by_code(src.rows(dk, year)):
            payload, tc, td, wmax, hy, ovp, amp_out = build_disease(rows, areas, dims, nA, nh)
            if not tc and not any(hy):
                continue
            ov_all[code] = ovp
            for a, v in amp_out.items():
                amp_files[a[:2]][a][code] = v
            size += write(os.path.join(out, "dz", dk, f"{code}.json"), payload)
            n_files += 1
            dz_meta[code][dk] = [tc, td, wmax]
            if dk == "o":
                week_max = max(week_max, wmax)
                grand += tc
        size += write_overview(out, dk, ov_all, areas, nh)
        for p, amps in amp_files.items():
            if p in areas.prov:
                size += write(os.path.join(out, "ov", dk, "amp", f"{p}.json"), amps)
        print(f"{label}: {n_files} โรค {size / 1e6:.1f} MB")
    if len(areas.order) != nA:
        sys.exit("พบพื้นที่ใหม่ระหว่างดึงข้อมูล (ไม่ควรเกิด) กรุณารันใหม่")

    names = {dz_code(c): (en, th, g) for c, en, th, g in names_all}
    groups = sorted({(names.get(c) or ("", "", ""))[2] or "อื่น ๆ" for c in dz_meta})
    diseases = []
    for c in sorted(dz_meta, key=lambda c: -(dz_meta[c].get("o") or [0])[0]):
        en, th, g = names.get(c) or (f"รหัส {c}", f"รหัส {c}", "")
        diseases.append({"k": c, "en": (en or th or c).strip(), "th": (th or en or c).strip(),
                         "g": groups.index(g or "อื่น ๆ"),
                         "o": dz_meta[c].get("o", [0, 0, 0]), "r": dz_meta[c].get("r", [0, 0, 0])})

    tambon, profile = False, None
    detail = year > today.year - args.detail_years      # รายตำบลมีไฟล์มาก ทำเฉพาะปีล่าสุด (Cloudflare จำกัดจำนวนไฟล์)
    village = getattr(src, "village", None)
    if getattr(src, "tsql", None) or src.is_sample or village:
        try:
            tn = {r["code"]: r["name"] for r in csv.DictReader(open(os.path.join(HERE, "tambon_names.csv"), encoding="utf-8"))}
            tambon = export_tambon(src, out, dims, areas, tn, week_max or 53, year, with_tambon=detail)
        except Exception as e:                                    # ส่วนรายตำบลไม่ควรทำให้ทั้งเว็บไม่อัปเดต
            print(f"คำเตือน: ดึงข้อมูลรายตำบล/รายวันไม่ได้ ({e}) จะข้ามส่วนนี้")
            rollback(src)
        if src.is_sample or getattr(src, "psql", None) or village:
            try:
                profile = export_profile(src, out, dims, areas, year)
                if village and not village.has_delay:
                    profile["delay_ok"] = False       # มีแค่เพศ × อายุ: เว็บซ่อนระยะเวลาและประเภทสถานพยาบาล
            except Exception as e:
                print(f"คำเตือน: ดึงข้อมูลลักษณะผู้ป่วยไม่ได้ ({e}) จะข้ามส่วนนี้")
                rollback(src)

    current = year == today.year
    be = year + 543
    meta = {
        "generated": args.generated or (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=7)).strftime("%Y-%m-%d %H:%M"),
        "is_sample": bool(src.is_sample),
        "year": be, "years": [be - 5 + i for i in range(6)], "current": current,
        "week_max": week_max, "week_now": epi_week(today) if current else 53,
        "lag_weeks": args.lag_weeks if current else 0,
        "grand_total": grand,
        "pop_year": pop_year,
        "hist_n": nh, "hist_years": sorted(hist_years),
        "dt": [{"k": k, "n": n} for k, n in DATA_TYPES],
        "dims": {"age": dims.age, "ptype": dims.ptype, "nation": dims.nation},
        "areas": areas.meta(dims.age),
        "groups": groups, "diseases": diseases,
        "tambon": bool(tambon and tambon.get("tambon")), "daily": (tambon or {}).get("daily", 0),
        "profile": profile,
    }
    write(os.path.join(out, "meta.json"), meta)
    if areas.unmatched:
        top = areas.unmatched.most_common(8)
        print(f"คำเตือน: จับคู่อำเภอไม่ได้ {len(areas.unmatched)} ค่า (นับเป็นไม่ระบุอำเภอ) เช่น {top}")
    print(f"ปี {be}: {len(diseases)} โรค · ผู้ป่วย {grand:,} ราย · ถึงสัปดาห์ {week_max}")
    return grand


def rollback(src):
    for c in {getattr(src, "conn", None), getattr(src, "tconn", None)} - {None}:
        try:
            c.rollback()
        except Exception:
            pass


def write_years(root):
    """data/years.json = ปีที่มีข้อมูล (ล่าสุดก่อน) + ยอดรวมแต่ละปี"""
    ys = []
    for d in glob.glob(os.path.join(root, "[0-9][0-9][0-9][0-9]", "meta.json")):
        try:
            m = json.load(open(d, encoding="utf-8"))
        except Exception:
            continue
        ys.append({"y": m["year"], "total": m.get("grand_total", 0), "week_max": m.get("week_max", 0),
                   "current": bool(m.get("current")), "generated": m.get("generated")})
    ys.sort(key=lambda x: -x["y"])
    if ys:
        write(os.path.join(root, "years.json"), {"years": ys, "latest": ys[0]["y"]})
    return ys


def parse_years(spec, cur):
    """'2564-2569' / '2021-2026' / '2568,2569' -> [ปี ค.ศ.]"""
    out = set()
    for part in spec.split(","):
        a, _, b = part.strip().partition("-")
        a, b = int(a), int(b or a)
        a, b = (a - 543 if a > 2400 else a), (b - 543 if b > 2400 else b)
        out.update(range(a, b + 1))
    return sorted(y for y in out if y <= cur)


def connect(dsn, pw_env, label):
    import psycopg2
    pw = os.environ.get(pw_env) or os.environ.get("PGPASSWORD")
    if pw is None and not os.path.exists(os.path.expanduser("~/.pgpass")):
        pw = getpass.getpass(f"รหัสผ่านฐานข้อมูล {label}: ")
    print(f"เชื่อมต่อ{label} …")
    try:
        return psycopg2.connect(dsn, password=pw, connect_timeout=10) if pw else psycopg2.connect(dsn, connect_timeout=10)
    except psycopg2.OperationalError as e:
        sys.exit(f"เชื่อมต่อฐานข้อมูลไม่ได้: {str(e).strip()}\n(ต่อ VPN แล้วหรือยัง? ทดสอบข้อมูลจำลองได้ด้วย --sample)")


# ---------- main ----------

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dsn", default=os.environ.get("DDS_DSN"),
                    help="ฐาน d506_food")
    ap.add_argument("--table", default="d506_food")
    ap.add_argument("--out", default=os.path.join(HERE, "..", "data"))
    ap.add_argument("--pop", help="ไฟล์ประชากรรายอำเภอ (ใช้เมื่อไม่ระบุ --pop-dsn; ค่าเริ่มต้น: ไฟล์ล่าสุดใน pop/)")
    ap.add_argument("--pop-dsn", default=os.environ.get("DDS_POP_DSN"),
                    help="ฐานประชากร เช่น host=<DB_HOST> port=5432 dbname=ref_d506 user=<DB_USER>")
    ap.add_argument("--pop-table", default="data_population_tmb_age_new")
    ap.add_argument("--year", type=int, help="ปีปัจจุบัน ค.ศ. (ค่าเริ่มต้น: ปีนี้)")
    ap.add_argument("--years", help="ปีที่จะสร้าง (ใช้กับ --sample) เช่น 2567-2569")
    ap.add_argument("--detail-years", type=int, default=2, help="สร้างรายตำบล/หมู่เฉพาะ N ปีล่าสุด (ไฟล์มาก)")
    ap.add_argument("--lag-weeks", type=int, default=2, help="จำนวนสัปดาห์ล่าสุดที่รายงานยังเข้าไม่ครบ")
    ap.add_argument("--sample", action="store_true", help="ใช้ข้อมูลจำลองแทนฐานข้อมูล")
    ap.add_argument("--csv", help="ไฟล์ CSV (หรือ .csv.gz) ที่ export จากตาราง d506_food ใช้แทนการต่อฐานข้อมูล")
    ap.add_argument("--village", help="ไฟล์ CSV จากตาราง d506_village_w_d (รายตำบล/หมู่ และเพศ) ใช้คู่กับ --csv")
    ap.add_argument("--generated", help="เวลาของข้อมูลที่แสดงบนเว็บ 'YYYY-MM-DD HH:MM' (ค่าเริ่มต้น --csv: เวลาแก้ไขไฟล์ CSV)")
    ap.add_argument("--reindex", metavar="DIR", help="เขียน years.json ใหม่จากโฟลเดอร์ปีใน DIR แล้วจบ")
    args = ap.parse_args()
    if args.reindex:
        ys = write_years(os.path.abspath(args.reindex))
        print("ปีที่มี:", ", ".join(str(y["y"]) for y in ys) or "(ไม่มี)")
        return
    t0 = time.time()
    today = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=7)).date()
    cur_year = args.year or today.year
    if cur_year != today.year:
        today = dt.date(cur_year, 12, 31)
    out_root = os.path.abspath(args.out)

    years = parse_years(args.years, cur_year) if args.years else [cur_year]
    if not args.sample and years != [cur_year]:
        sys.exit("d506_food มีเฉพาะปีปัจจุบัน (ปีย้อนหลังต้องรอตารางสรุปใหม่ ดู docs/ออกแบบตารางสรุป d506_food ใหม่.md)")

    for year in years:
        pop = load_pop(args, year)
        if args.sample:
            from sample_data import SampleSource
            day = today if year == today.year else dt.date(year, 12, 31)
            src = SampleSource(args.pop or find_pop(), os.path.join(HERE, "tambon_names.csv"), day, seed=506 + year - cur_year)
        elif args.csv:
            if not args.generated:
                mt = dt.datetime.fromtimestamp(os.path.getmtime(args.csv), dt.timezone.utc) + dt.timedelta(hours=7)
                args.generated = mt.strftime("%Y-%m-%d %H:%M")
            # ประชากรยังเป็นกลุ่ม 0-4 แต่ข้อมูลผู้ป่วยแยก <1 / 1-4 -> รวมให้ตรงกับตัวหาร
            pa = set(pop_ages(Areas(pop[0])))
            age_map = {"<1": "0-4", "1-4": "0-4"} if "0-4" in pa and "1-4" not in pa else {}
            if age_map:
                print("ประชากรไม่แยกกลุ่ม <1 / 1-4: รวมผู้ป่วยสองกลุ่มนี้เป็น 0-4")
            src = CsvSource(args.csv, age_map)
            if args.village:
                name2code = {en.strip(): c for c, (en, th, g) in src.names.items() if en}
                src.village = VillageCsv(args.village, name2code, year)
        else:
            if not args.dsn:
                sys.exit("ไม่ได้ระบุแหล่งข้อมูล: ใช้ --csv <ไฟล์ d506_food.csv> หรือ --dsn (ตัวแปร DDS_DSN) หรือ --sample")
            src = DbSource(connect(args.dsn, "PGPASSWORD", "ฐาน d506_food"), args.table)
        try:
            export_year(src, os.path.join(out_root, str(year + 543)), year, today, args, src.diseases(), pop)
        finally:
            if hasattr(src, "close"):
                src.close()
    ys = write_years(out_root)
    print(f"\nเสร็จ {len(years)} ปี ({', '.join(str(y + 543) for y in years)}) · ปีที่มีทั้งหมด "
          f"{', '.join(str(y['y']) for y in ys)} · {time.time() - t0:.0f} วินาที")


if __name__ == "__main__":
    main()
