"""แปลงไฟล์ประชากรกลางปี (Excel แท็บละปี ระดับตำบล) -> CSV รายอำเภอสำหรับ export_all.py

    python3 sql/pop_xlsx_to_csv.py input/population.xlsx input/population.csv

แท็บที่มีคอลัมน์ year_pop, code_chw, chw, code_amp, amp, SKR, border, age_gr, gender, pop เท่านั้นที่ถูกอ่าน
(แท็บคำอธิบายข้ามไป) · รวมตำบลเป็นอำเภอ ไฟล์เล็กลงมาก · ใช้ไลบรารีมาตรฐานของ Python อย่างเดียว
"""
import csv
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
KEYS = ["year_pop", "code_chw", "chw", "code_amp", "amp", "SKR", "border", "age_gr", "gender"]


def col_index(ref):
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def shared_strings(z):
    if "xl/sharedStrings.xml" not in z.namelist():
        return []
    out = []
    for _, el in ET.iterparse(z.open("xl/sharedStrings.xml")):
        if el.tag == NS + "si":
            out.append("".join(t.text or "" for t in el.iter(NS + "t")))
            el.clear()
    return out


def sheet_rows(z, path, ss):
    """แถวของแท็บทีละแถว (list ของข้อความ) อ่านแบบ stream ไม่โหลดทั้งแท็บ"""
    for _, el in ET.iterparse(z.open(path)):
        if el.tag != NS + "row":
            continue
        vals = {}
        for c in el.iter(NS + "c"):
            t, v = c.get("t"), c.find(NS + "v")
            if t == "inlineStr":
                val = "".join(x.text or "" for x in c.iter(NS + "t"))
            elif v is None:
                continue
            else:
                val = ss[int(v.text)] if t == "s" else v.text
            vals[col_index(c.get("r"))] = val
        el.clear()
        if vals:
            yield [vals.get(i, "") for i in range(max(vals) + 1)]


def main(src, dst):
    z = zipfile.ZipFile(src)
    wb = ET.fromstring(z.read("xl/workbook.xml"))
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    ss = shared_strings(z)
    acc = defaultdict(float)
    for sh in wb.find(NS + "sheets"):
        name, path = sh.get("name"), "xl/" + rels[sh.get(RNS + "id")].lstrip("/").replace("xl/", "")
        it = sheet_rows(z, path, ss)
        head = next(it, [])
        idx = {h.strip(): i for i, h in enumerate(head)}
        if not all(k in idx for k in KEYS + ["pop"]):
            print(f"ข้ามแท็บ {name} (ไม่ใช่ตารางประชากร)")
            continue
        n = 0
        for r in it:
            get = lambda k: (r[idx[k]] if idx[k] < len(r) else "").strip()
            try:
                p = float(get("pop").replace(",", "") or 0)
            except ValueError:
                continue
            # ตัวเลขจาก Excel อาจเป็น "2563.0" / "10.0" -> ตัด .0
            key = tuple(re.sub(r"^(\d+)\.0+$", r"\1", get(k)) for k in KEYS)
            acc[key] += p
            n += 1
        print(f"แท็บ {name}: {n:,} แถว")
    with open(dst, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(KEYS + ["pop"])
        for k in sorted(acc):
            w.writerow([*k, int(round(acc[k]))])
    years = defaultdict(int)
    for k, v in acc.items():
        years[k[0]] += v
    print(f"เขียน {dst}: {len(acc):,} แถว (อำเภอ × อายุ × เพศ)")
    for y in sorted(years):
        print(f"  ปี {y}: {int(years[y]):,} คน")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
