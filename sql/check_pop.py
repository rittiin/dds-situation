"""ตรวจตารางประชากรใหม่ ref_d506.data_population_tmb_age_new (เครื่อง .56 เท่านั้น)

    python3 check_pop.py | tee pop_check.txt

รหัสผ่าน: PGPASSWORD หรือ Airflow Connection d506_dashboard · พิมพ์เฉพาะยอดรวม
"""
import json
import os
import subprocess

import psycopg2

NEW, OLD = "data_population_tmb_age_new", "data_population_all"


def pw56():
    if os.environ.get("PGPASSWORD"):
        return os.environ["PGPASSWORD"]
    try:
        out = subprocess.run(["airflow", "connections", "get", "d506_dashboard", "-o", "json"],
                             capture_output=True, text=True, timeout=120).stdout
        return json.loads(out)[0]["password"]
    except Exception:
        return None


HOST, USER = os.environ.get("DB_HOST"), os.environ.get("DB_USER")
if not HOST or not USER:
    raise SystemExit("ตั้งตัวแปร DB_HOST และ DB_USER ก่อน (เช่น DB_HOST=<เครื่องฐานข้อมูล> DB_USER=<ผู้ใช้> python3 check_pop.py)")
c = psycopg2.connect(f"host={HOST} port=5432 dbname=ref_d506 user={USER}", password=pw56(), connect_timeout=10)
c.autocommit = True


def show(title, sql):
    print(f"\n== {title}")
    cur = c.cursor()
    try:
        cur.execute(sql)
        print("  " + " | ".join(d[0] for d in cur.description))
        for r in cur.fetchall():
            print("  " + " | ".join("" if v is None else str(v) for v in r))
    except Exception as e:
        print(f"  (รันไม่ได้: {str(e).strip().splitlines()[0]})")
    cur.close()


show("1) คอลัมน์", f"SELECT column_name, data_type FROM information_schema.columns WHERE table_name = '{NEW}' ORDER BY ordinal_position")
show("2) รายปี: ประชากร | จังหวัด | อำเภอ | แถว", f"""
    SELECT year_pop, sum(pop), count(DISTINCT code_chw), count(DISTINCT code_amp), count(*) FROM {NEW} GROUP BY 1 ORDER BY 1""")
show("3) กลุ่มอายุ (ปีล่าสุด)", f"""
    SELECT age_gr, count(*), sum(pop) FROM {NEW} WHERE year_pop::text = (SELECT max(year_pop)::text FROM {NEW}) GROUP BY 1 ORDER BY 1""")
show("4) เพศ / เขตสุขภาพ / ชายแดน (ปีล่าสุด)", f"""
    SELECT 'gender', gender, sum(pop) FROM {NEW} WHERE year_pop::text = (SELECT max(year_pop)::text FROM {NEW}) GROUP BY 2
    UNION ALL SELECT 'SKR', "SKR", sum(pop) FROM {NEW} WHERE year_pop::text = (SELECT max(year_pop)::text FROM {NEW}) GROUP BY 2
    UNION ALL SELECT 'border', border, sum(pop) FROM {NEW} WHERE year_pop::text = (SELECT max(year_pop)::text FROM {NEW}) GROUP BY 2
    ORDER BY 1, 2""")
show("5) เทียบตารางเดิมรายปี: ใหม่ | เดิม | อำเภอที่ยอดต่างกัน", f"""
    WITH n AS (SELECT year_pop::text AS y, code_amp::text AS a, sum(pop) AS p FROM {NEW} GROUP BY 1, 2),
         o AS (SELECT year_pop::text AS y, code_amp::text AS a, sum(pop) AS p FROM {OLD} GROUP BY 1, 2)
    SELECT coalesce(n.y, o.y) AS y, sum(n.p) AS new_pop, sum(o.p) AS old_pop,
           count(*) FILTER (WHERE coalesce(n.p, 0) <> coalesce(o.p, 0)) AS amp_diff
    FROM n FULL JOIN o ON n.y = o.y AND n.a = o.a
    WHERE coalesce(n.y, o.y) >= '2563' GROUP BY 1 ORDER BY 1""")
show("6) ตัวอย่างรหัส (ความยาว) ของคอลัมน์ที่น่าจะเป็นตำบล", f"""
    SELECT column_name FROM information_schema.columns
    WHERE table_name = '{NEW}' AND (column_name ILIKE '%tmb%' OR column_name ILIKE '%tambon%' OR column_name ILIKE '%tam%')""")
print("\nเสร็จ · ส่งไฟล์ pop_check.txt กลับมา")
