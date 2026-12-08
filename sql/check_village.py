"""ตรวจตารางระดับตำบลบนเครื่อง .56 (ไม่ต่อ .55) ก่อนใช้ทำรายตำบล/หมู่บ้าน และพีระมิดอายุ-เพศ

    python3 check_village.py | tee village_check.txt

รหัสผ่าน: PGPASSWORD หรือ Airflow Connection d506_dashboard · พิมพ์เฉพาะยอดรวมและค่าของกลุ่ม ไม่มีข้อมูลรายบุคคล
"""
import json
import os
import subprocess
import time

import psycopg2

H56 = f"host={os.environ.get('DB_HOST', '')} port=5432 user={os.environ.get('DB_USER', '')}"   # ตั้ง DB_HOST / DB_USER ก่อนรัน
ONSET = "ตามวันและสถานที่เริ่มป่วย"


def pw56():
    if os.environ.get("PGPASSWORD"):
        return os.environ["PGPASSWORD"]
    try:
        out = subprocess.run(["airflow", "connections", "get", "d506_dashboard", "-o", "json"],
                             capture_output=True, text=True, timeout=120).stdout
        return json.loads(out)[0]["password"]
    except Exception:
        return None


def connect(db):
    pw = pw56()
    c = psycopg2.connect(f"{H56} dbname={db}", password=pw, connect_timeout=10) if pw else psycopg2.connect(f"{H56} dbname={db}")
    c.autocommit = True
    return c


def show(conn, title, sql, args=None, limit=80):
    print(f"\n== {title}")
    t = time.time()
    cur = conn.cursor()
    try:
        cur.execute(sql, args)
        rows = cur.fetchall()
        print("  " + " | ".join(d[0] for d in cur.description))
    except Exception as e:
        print(f"  (รันไม่ได้: {str(e).strip().splitlines()[0]})")
        return []
    finally:
        cur.close()
    for r in rows[:limit]:
        print("  " + " | ".join("" if v is None else (f"{v:,.0f}" if isinstance(v, float) else str(v)) for v in r))
    if len(rows) > limit:
        print(f"  … อีก {len(rows) - limit} แถว")
    if not rows:
        print("  (ไม่มีแถว)")
    print(f"  [{time.time() - t:.0f} วิ]")
    return rows


print("ตรวจเมื่อ", time.strftime("%Y-%m-%d %H:%M"))
c = connect("d506_dashboard")
W, N = "d506_village_w_d", "d506_village_nation"

for t in (W, N):
    show(c, f"{t}: คอลัมน์", "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = %s ORDER BY ordinal_position", (t,), 100)
    cnt = "this_year" if t == W else "count"
    show(c, f"{t}: แถว ผู้ป่วย ผู้เสียชีวิต รายปี", f"""
        SELECT year_onset, count(*), sum({cnt}), sum(death), min(week_onset), max(week_onset)
        FROM {t} GROUP BY 1 ORDER BY 1""")
    for col in ("gender_name", "age_group", "patient_type"):
        show(c, f"{t}: ค่าของ {col}", f"SELECT {col}, count(*), sum({cnt}) FROM {t} GROUP BY 1 ORDER BY 3 DESC NULLS LAST", limit=20)
    show(c, f"{t}: ค่าของ nation (30 อันดับ)", f"SELECT nation, sum({cnt}) FROM {t} GROUP BY 1 ORDER BY 2 DESC NULLS LAST", limit=30)

# รูปแบบรหัสพื้นที่
show(c, f"{W}: ตัวอย่างรหัสพื้นที่ (ความยาว)", f"""
    SELECT length(chw_code), length(code4amp), length(code4tmb), length(code_amp), count(*),
           min(chw_code), min(code4amp), min(code4tmb), min(code_amp)
    FROM {W} GROUP BY 1, 2, 3, 4 ORDER BY 5 DESC""", limit=10)
show(c, f"{N}: ตัวอย่างรหัสพื้นที่ (ความยาว)", f"""
    SELECT length(chw_code), length(amp_code), length(tmb_code), count(*), min(chw_code), min(amp_code), min(tmb_code)
    FROM {N} GROUP BY 1, 2, 3 ORDER BY 4 DESC""", limit=10)

# หมู่: ผลรวมคอลัมน์หมู่ + ไม่ระบุ เทียบ this_year
cur = c.cursor()
cur.execute("SELECT column_name FROM information_schema.columns WHERE table_name = %s AND (column_name LIKE 'หมู่%%' OR column_name = 'ไม่ระบุ')", (W,))
moo_cols = [r[0] for r in cur.fetchall()]
cur.close()
if moo_cols:
    s = " + ".join(f'coalesce("{m}", 0)' for m in moo_cols)
    show(c, f"{W}: ผลรวมหมู่ {len(moo_cols)} คอลัมน์ (รวมไม่ระบุ) เทียบ this_year (ปีล่าสุด)", f"""
        SELECT year_onset, sum({s}), sum(this_year), sum(coalesce("ไม่ระบุ", 0))
        FROM {W} GROUP BY 1 ORDER BY 1 DESC LIMIT 3""")

# โรค: ชื่อใน village_w_d เทียบ d506_food
show(c, f"{W}: ชื่อโรคที่จับคู่กับ d506_food ไม่ได้", f"""
    SELECT w.disease, sum(w.this_year) FROM {W} w
    LEFT JOIN (SELECT DISTINCT disease FROM d506_food) f ON f.disease = w.disease
    WHERE f.disease IS NULL GROUP BY 1 ORDER BY 2 DESC""")
show(c, f"{W}: ชื่อโรคเดียวกันแต่หลายรหัสใน d506_food (จับคู่ด้วยชื่อแล้วกำกวม)", """
    SELECT disease, string_agg(DISTINCT ltrim(trim(epidem_report_group_code), '0'), ',') FROM d506_food
    GROUP BY 1 HAVING count(DISTINCT ltrim(trim(epidem_report_group_code), '0')) > 1""")

# ยอดรายโรคปีนี้: d506_food vs village_nation vs village_w_d
yr = int(time.strftime("%Y"))
show(c, "ยอดปีนี้รายโรค: d506_food | village_nation | village_w_d (20 โรคแรก)", f"""
    WITH f AS (SELECT ltrim(trim(epidem_report_group_code), '0') AS code, max(disease) AS disease, sum(this_year) AS food, sum(death_this_year) AS fd
               FROM d506_food WHERE data_type = %s GROUP BY 1),
         n AS (SELECT ltrim(trim(epidem_report_group_code), '0') AS code, sum(count) AS nat, sum(death) AS nd
               FROM {N} WHERE year_onset::text IN (%s, %s) GROUP BY 1),
         w AS (SELECT disease, sum(this_year) AS vil, sum(death) AS wd
               FROM {W} WHERE year_onset::text IN (%s, %s) GROUP BY 1)
    SELECT f.code, f.disease, f.food, n.nat, w.vil, f.fd, n.nd, w.wd
    FROM f LEFT JOIN n USING (code) LEFT JOIN w ON w.disease = f.disease
    ORDER BY f.food DESC NULLS LAST LIMIT 20""", (ONSET, str(yr), str(yr + 543), str(yr), str(yr + 543)))

# ตาราง ref
r = connect("ref_d506")
for t in ("ref_border_chw", "ref_border_amp"):
    show(r, f"{t}: จำนวนแถว และค่าของ border/region", f"SELECT region, border, count(*) FROM {t} GROUP BY 1, 2 ORDER BY 1, 2", limit=40)
show(r, "ref_d506 บน .56 มี chospital อยู่หรือไม่", """
    SELECT table_name FROM information_schema.tables WHERE table_name ILIKE '%hosp%'""")

print("\nเสร็จ · ส่งไฟล์ village_check.txt กลับมา")
