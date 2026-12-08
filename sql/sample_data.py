"""ข้อมูลจำลองรูปแบบเดียวกับตาราง d506_food (ใช้ตอนพัฒนาเว็บ เมื่อต่อฐานข้อมูลไม่ได้)

    python3 export_all.py --sample --out ../data

สร้างแถวหน้าตาเดียวกับผลของ query ใน export_all.py แล้วส่งเข้าขั้นตอนเดียวกันทุกอย่าง
ตัวเลขไม่ใช่ข้อมูลจริง เว็บจะขึ้นแถบเตือน "ข้อมูลตัวอย่าง" (meta.is_sample)
ต้องมี numpy (ใช้เฉพาะโหมดนี้)
"""
import csv
import math
from collections import defaultdict

import numpy as np

ONSET = "ตามวันและสถานที่เริ่มป่วย"
REPORT = "ตามวันและสถานที่รายงาน"

# รหัส, ชื่ออังกฤษ, ชื่อไทย, กลุ่ม, ผู้ป่วยต่อปี, อัตราป่วยตาย, รูปแบบฤดูกาล, อัตรา IPD
G_FOOD = "โรคติดต่อทางอาหารและน้ำ"
G_RESP = "โรคติดต่อทางระบบหายใจ"
G_VEC = "โรคติดต่อนำโดยแมลง"
G_ZOO = "โรคติดต่อจากสัตว์สู่คน"
G_VAC = "โรคติดต่อที่ป้องกันได้ด้วยวัคซีน"
G_STD = "โรคติดต่อทางเพศสัมพันธ์"
G_OTH = "โรคติดต่ออื่น ๆ"
DISEASES = [
    ("02", "Acute diarrhea", "อุจจาระร่วง", G_FOOD, 1050000, 0.00002, "winter", 0.10),
    ("03", "Food poisoning", "อาหารเป็นพิษ", G_FOOD, 95000, 0.00001, "summer", 0.12),
    ("04", "Typhoid fever", "ไข้ไทฟอยด์", G_FOOD, 700, 0.002, "flat", 0.4),
    ("06", "Bacillary dysentery", "บิดจากเชื้อชิเกลลา", G_FOOD, 900, 0.0005, "rain", 0.3),
    ("11", "Hepatitis A", "ไวรัสตับอักเสบ เอ", G_FOOD, 400, 0.001, "flat", 0.35),
    ("14", "Conjunctivitis", "ตาแดงจากไวรัส", G_OTH, 110000, 0.0, "rain", 0.0),
    ("15", "Influenza, (Flu)", "ไข้หวัดใหญ่", G_RESP, 600000, 0.00015, "flu", 0.12),
    ("16", "Chickenpox", "อีสุกอีใส", G_VAC, 32000, 0.00003, "winter", 0.03),
    ("18", "Fever of unknown origin", "ไข้ไม่ทราบสาเหตุ", G_OTH, 160000, 0.00002, "rain", 0.15),
    ("21", "Measles", "ไข้หัด", G_VAC, 1600, 0.001, "winter", 0.3),
    ("22", "Measles with complications", "ไข้หัดที่มีโรคแทรกซ้อน", G_VAC, 120, 0.01, "winter", 0.8),
    ("24", "Pertussis", "ไอกรน", G_VAC, 650, 0.004, "flat", 0.5),
    ("26", "Dengue fever", "ไข้เด็งกี", G_VEC, 26000, 0.0004, "dengue", 0.6),
    ("27", "Dengue haemorrhagic fever (DHF)", "ไข้เลือดออก", G_VEC, 11500, 0.0015, "dengue", 0.85),
    ("31", "Pneumonia", "ปอดอักเสบ", G_RESP, 330000, 0.0015, "flu", 0.45),
    ("37", "Syphilis", "ซิฟิลิส", G_STD, 9000, 0.0, "flat", 0.05),
    ("42", "Rabies, Hydrophobia", "โรคพิษสุนัขบ้า", G_ZOO, 4, 1.0, "flat", 1.0),
    ("43", "Leptospirosis", "เลปโตสไปโรสิส", G_ZOO, 4200, 0.012, "rain", 0.6),
    ("44", "Scrub typhus", "สครับไทฟัส", G_VEC, 7500, 0.001, "rain", 0.4),
    ("66", "Dengue shock syndrome (DSS)", "ไข้เลือดออกช็อก", G_VEC, 260, 0.06, "dengue", 1.0),
    ("71", "Hand, foot and mouth disease", "มือ เท้า ปาก", G_OTH, 75000, 0.00002, "rain", 0.08),
    ("72", "Melioidosis", "เมลิออยโดสิส", G_ZOO, 3600, 0.05, "rain", 0.8),
    ("78", "Coronavirus disease 2019 (COVID-19),MISC from COVID-19", "โควิด 19", G_RESP, 230000, 0.0003, "covid", 0.05),
]
# ตัวคูณยอดรายปีของ 5 ปีก่อน -> ปีนี้ (ระบบรายงานครอบคลุมมากขึ้นทุกปีเหมือนข้อมูลจริง)
YEAR_SCALE = [0.35, 0.5, 0.65, 0.8, 1.0, 0.95]

AGES = ["0-4", "5-9", "10-14", "15-19", "20-29", "30-39", "40-49", "50-59", "60+"]
AGE_W = {
    "child": [0.18, 0.2, 0.12, 0.06, 0.1, 0.1, 0.08, 0.07, 0.09],
    "adult": [0.03, 0.04, 0.05, 0.08, 0.17, 0.17, 0.16, 0.15, 0.15],
    "old": [0.08, 0.04, 0.03, 0.03, 0.06, 0.08, 0.12, 0.18, 0.38],
    "even": [0.08, 0.09, 0.08, 0.06, 0.13, 0.14, 0.13, 0.13, 0.16],
}
AGE_OF = {"15": "child", "16": "child", "71": "child", "21": "child", "22": "child", "24": "child", "26": "child",
          "27": "child", "66": "child", "31": "old", "72": "old", "37": "adult", "43": "adult", "44": "adult",
          "78": "even", "02": "even", "03": "even", "14": "even", "18": "even"}
NATIONS = ["ไทย", "พม่า ลาว กัมพูชา", "อื่นๆ", "ไม่ระบุ"]
NATION_W = [0.9, 0.025, 0.01, 0.065]
PTYPES = ["OPD", "IPD"]
FLOOD = ["พื้นที่น้ำท่วม", "ไม่ใช่พื้นที่น้ำท่วม"]
GENDERS = ["ชาย", "หญิง"]


def season(kind, weeks):
    w = np.arange(1, weeks + 1)
    if kind == "flu":
        s = 0.35 + np.exp(-((w - 36) / 5.0) ** 2) * 1.6 + np.exp(-((w - 4) / 4.0) ** 2) * 0.9
    elif kind == "dengue":
        s = 0.25 + np.exp(-((w - 30) / 7.0) ** 2) * 1.8
    elif kind == "rain":
        s = 0.5 + np.exp(-((w - 33) / 9.0) ** 2) * 1.2
    elif kind == "winter":
        s = 0.7 + np.exp(-((w - 3) / 5.0) ** 2) * 0.8 + np.exp(-((w - 52) / 4.0) ** 2) * 0.8
    elif kind == "summer":
        s = 0.6 + np.exp(-((w - 16) / 6.0) ** 2) * 0.9
    elif kind == "covid":
        s = 0.1 + np.exp(-((w - 22) / 3.5) ** 2) * 2.5
    else:
        s = np.ones(weeks)
    return s / s.sum()


def epi_week(d):
    import datetime as dt
    j = dt.date(d.year, 1, 1)
    start = j - dt.timedelta(days=(j.weekday() + 1) % 7)
    return (d - start).days // 7 + 1


class SampleSource:
    """อินเทอร์เฟซเดียวกับ DbSource ใน export_all.py"""
    is_sample = True

    def __init__(self, pop_path, tambon_csv, today, seed=506):
        self.rng = np.random.default_rng(seed)
        self.cur_week = epi_week(today)
        self.today = today
        amps, chw_name = [], {}
        popd = defaultdict(int)
        for r in csv.DictReader(open(pop_path, encoding="utf-8-sig")):
            popd[(r["code_chw"], r["code_amp"], r["amp"])] += int(r["pop"])
            chw_name[r["code_chw"]] = r["chw"]
        for (c, a, n), p in sorted(popd.items(), key=lambda x: x[0][1]):
            amps.append((c, a, n, p))
        self.amps = amps
        self.chw_name = chw_name
        pop = np.array([a[3] for a in amps], float)
        # ภูมิภาคมีอัตราป่วยต่างกันเล็กน้อย + เขตเมืองสูงกว่า
        reg = self.rng.lognormal(0, 0.45, len(amps))
        self.amp_w = pop * reg / (pop * reg).sum()
        self.flood = {a[1]: FLOOD[0] if self.rng.random() < 0.12 else FLOOD[1] for a in amps}
        self.tambons = defaultdict(list)          # อำเภอ -> [รหัสตำบล]
        for r in csv.DictReader(open(tambon_csv, encoding="utf-8")):
            self.tambons[r["code"][:4]].append(r["code"])

    # ---------- ส่วนที่ export_all.py เรียก ----------
    def diseases(self):
        return [(c, en, th, g) for c, en, th, g, *_ in DISEASES]

    def dims(self):
        areas = [(self.chw_name[c], n, self.flood[a]) for c, a, n, _ in self.amps]
        areas.append(("ไม่ทราบ", "ไม่ทราบ", FLOOD[1]))
        return {"age": AGES, "ptype": PTYPES, "nation": NATIONS, "areas": areas}

    def rows(self, data_type, year=None):
        """(week, code, chw, amp, age, ptype, nation, this, y1..y5, death_this) เรียงตามรหัสโรค"""
        lagged = data_type in (REPORT, "r")
        cw = self.cur_week
        na, ng, nn = len(self.amps), len(AGES), len(NATIONS)
        for code, en, th, g, total, cfr, kind, ipd in DISEASES:
            rng = np.random.default_rng(int(code) * 7 + (1 if lagged else 0) + (self.today.year % 100) * 1000)
            sea = season(kind, 53)
            age_p = np.array(AGE_W[AGE_OF.get(code, "even")])
            # ความน่าจะเป็นของแต่ละช่อง (อำเภอ, อายุ, ผู้ป่วยใน/นอก, สัญชาติ)
            p = (self.amp_w[:, None, None, None] * age_p[None, :, None, None]
                 * np.array([1 - ipd, ipd])[None, None, :, None] * np.array(NATION_W)[None, None, None, :]).ravel()
            p /= p.sum()
            exps = []
            for yi, scale in enumerate(YEAR_SCALE):            # yi 0 = 5 ปีก่อน ... 5 = ปีนี้
                e = total * scale * sea * rng.lognormal(0, 0.12, 53)
                if kind == "covid" and yi < 3:
                    e = e * 3
                exps.append(e)
            buf = {}                                           # สัปดาห์ -> [ปีนี้, y1..y5, ตาย] x ช่อง
            for w in range(1, 54):
                for yi in range(6):
                    col = 5 - yi                               # 0 ปีนี้, 1 ปีที่แล้ว ...
                    if yi == 5:
                        if w > cw:
                            continue
                        # รายงานสัปดาห์ล่าสุดยังเข้าไม่ครบ
                        exp_w = exps[yi][w - 1] * (0.4 if w == cw else 0.8 if w == cw - 1 else 1.0)
                    else:
                        if w == 53 and yi % 2:
                            continue
                        exp_w = exps[yi][w - 1]
                    n = rng.poisson(exp_w)
                    if n == 0:
                        continue
                    # วันรายงานช้ากว่าวันเริ่มป่วย 0-2 สัปดาห์
                    split = rng.multinomial(n, [0.55, 0.35, 0.10]) if lagged else [n]
                    for lag, m in enumerate(split):
                        ww = w + lag
                        if m == 0 or ww > 53 or (yi == 5 and ww > cw):
                            continue
                        b = buf.get(ww)
                        if b is None:
                            b = buf[ww] = np.zeros((7, len(p)), np.int32)
                        cnt = rng.multinomial(m, p)
                        b[col] += cnt
                        if yi == 5 and cfr > 0:
                            b[6] += rng.binomial(cnt, min(cfr, 1.0))
                b = buf.pop(w, None)                           # สัปดาห์ w ได้ยอดครบแล้ว
                if b is None:
                    continue
                for i in np.nonzero(b.any(axis=0))[0]:
                    v = b[:, i]
                    i = int(i)
                    n_ = i % nn; i //= nn
                    pt = i % 2; i //= 2
                    ag = i % ng; i //= ng
                    c, a, name, _ = self.amps[i]
                    # ข้อมูลจริงอาจเก็บชื่อแทนรหัส: จำลองทั้งสองแบบให้ตัวแปลงพื้นที่ได้ทดสอบ
                    chw = self.chw_name[c] if i % 3 else c
                    yield (str(w), code, chw, name, AGES[ag], PTYPES[pt], NATIONS[n_],
                           int(v[0]), int(v[1]), int(v[2]), int(v[3]), int(v[4]), int(v[5]), int(v[6]))

    HOSPS = ["โรงพยาบาลส่งเสริมสุขภาพตำบล", "โรงพยาบาลชุมชน", "โรงพยาบาลทั่วไป", "โรงพยาบาลศูนย์", "โรงพยาบาลเอกชน", "คลินิก/อื่น ๆ"]

    def _cases(self):
        """รายผู้ป่วยจำลอง (เก็บไว้ใช้ทั้ง tambon_rows และ profile_rows)"""
        if getattr(self, "_case_cache", None) is not None:
            return self._case_cache
        import datetime as dt
        age_mid = [2, 7, 12, 17, 25, 35, 45, 55, 70]
        out = []
        rng = self.rng
        today = self.today
        hosp_p = [0.3, 0.32, 0.18, 0.08, 0.09, 0.03]
        for code, wk, amp_i, ag, pt, nt, c, d in self._tambon_base():
            a = self.amps[amp_i][1]
            tl = self.tambons.get(a) or [a + "00"]
            j = dt.date(today.year, 1, 1)
            start = j - dt.timedelta(days=(j.weekday() + 1) % 7) + dt.timedelta(weeks=wk - 1)
            # สุ่มวันภายในสัปดาห์ เฉพาะวันที่อยู่ในปีนี้และไม่เกินวันนี้ (สัปดาห์แรก/สุดท้ายมีไม่ครบ 7 วัน)
            lo_d = max(start, dt.date(today.year, 1, 1))
            hi_d = min(start + dt.timedelta(days=6), today)
            span = (hi_d - lo_d).days + 1
            if span <= 0:
                continue
            for _ in range(c):
                day = lo_d + dt.timedelta(days=int(rng.integers(span)))
                t = tl[rng.integers(len(tl))]
                moo = int(rng.integers(1, 13)) if a[:2] != "10" else 0
                # ผู้ชายป่วยมากกว่าเล็กน้อยในวัยทำงาน
                male = rng.random() < (0.56 if 4 <= ag <= 7 else 0.5)
                h = int(rng.choice(6, p=hosp_p)) if pt == 0 else int(rng.choice(6, p=[0.02, 0.38, 0.32, 0.18, 0.1, 0.0]))
                d_treat = int(min(30, rng.geometric(0.45) - 1))
                d_rep = d_treat + int(min(40, rng.geometric(0.35) - 1))
                dead = 1 if d and rng.random() < d / c else 0
                out.append((day, code, t, moo, "ชาย" if male else "หญิง", age_mid[ag], nt, pt, dead, h, d_treat, d_rep))
        self._case_cache = out
        return out

    def tambon_rows(self, year=None):
        """(วันเริ่มป่วย, code, จังหวัด 2, อำเภอ 2, ตำบล 2, หมู่, เพศ, อายุ(ปี), สัญชาติ, ประเภทผู้ป่วย, ผู้ป่วย, เสียชีวิต)
        รหัสแยกส่วนแบบ epidem_*_code ของ DDS · ปีนี้เท่านั้น เรียงตามรหัสโรค"""
        for day, code, t, moo, sex, age, nt, pt, dead, *_ in self._cases():
            yield (day, code, t[:2], t[2:4], t[4:6], moo, sex, age, NATIONS[nt], PTYPES[pt], 1, dead)

    def profile_rows(self, year=None):
        """(code, จังหวัด, เพศ, อายุ, ประเภทสถานพยาบาล, วันถึงรักษา, วันถึงรายงาน, เสียชีวิต, ผู้ป่วย)"""
        agg = defaultdict(lambda: [0, 0])
        for day, code, t, moo, sex, age, nt, pt, dead, h, dtr, drp in self._cases():
            k = (code, t[:2], sex, age, self.HOSPS[h], dtr, drp)
            agg[k][0] += dead
            agg[k][1] += 1
        for k, (dd, c) in agg.items():
            yield (*k, dd, c)

    def _tambon_base(self):
        # ใช้แถวปีนี้ของ ONSET จากโรคที่ยอดไม่มากเกินไป (โหมดตัวอย่างไม่ต้องครบทุกโรค)
        keep = {"03", "15", "26", "27", "66", "43", "71", "14", "72", "44", "31", "06", "04", "21"}
        amp_idx = {(self.chw_name[c], n): i for i, (c, a, n, _) in enumerate(self.amps)}
        amp_idx.update({(c, n): i for i, (c, a, n, _) in enumerate(self.amps)})
        for r in self.rows(ONSET):
            wk, code, chw, amp, age, pt, nt, c0 = r[:8]
            if code not in keep or c0 == 0:
                continue
            yield code, int(wk), amp_idx[(chw, amp)], AGES.index(age), PTYPES.index(pt), NATIONS.index(nt), c0, r[13]
