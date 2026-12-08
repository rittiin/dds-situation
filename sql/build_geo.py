"""สร้างไฟล์แผนที่ของเว็บ -> data/geo/ (ใช้ครั้งเดียว ขอบเขตการปกครองไม่ค่อยเปลี่ยน)

ต้นทางคือแผนที่ที่ฉายแล้วของโปรเจกต์ dds-flood-2569 (กว้าง 600, lat0 13.5°)
    data/map.json            จังหวัด  {w, h, p:[{c, d}]}
    data/map/<จังหวัด>.json   อำเภอ + ตำบล {a:[{c, d}], t:[{c, a, d}]}

ผลลัพธ์
    data/geo/th.json          จังหวัดทั้งประเทศ
    data/geo/amp.json         อำเภอทั้งประเทศ (ลดรายละเอียดลง ใช้กับแผนที่ภาพรวม)
    data/geo/prov/<จ>.json    อำเภอ + ตำบลของจังหวัด (รายละเอียดเต็ม ใช้หน้ารายตำบล)

    python3 build_geo.py "/path/to/dds-flood-2569/data"
"""
import json
import math
import os
import re
import shutil
import sys

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join("..", "..", "dds-flood-2569", "data")
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data", "geo")


def dp(pts, eps):
    """Douglas-Peucker"""
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    imax, dmax = 0, 0.0
    for i in range(1, len(pts) - 1):
        p = pts[i]
        d = (abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / L) if L else math.hypot(p[0] - a[0], p[1] - a[1])
        if d > dmax:
            imax, dmax = i, d
    if dmax > eps:
        return dp(pts[:imax + 1], eps)[:-1] + dp(pts[imax:], eps)
    return [a, b]


def simplify(d, eps, nd):
    out = []
    for ring in re.findall(r"M([^Z]+)Z", d):
        pts = [tuple(map(float, p.split(","))) for p in ring.split("L")]
        s = dp(pts + [pts[0]], eps)[:-1]
        if len(s) < 3:
            continue
        out.append("M" + "L".join(f"{x:.{nd}f},{y:.{nd}f}" for x, y in s) + "Z")
    return "".join(out)


def dump(obj, path):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    return os.path.getsize(path)


def main():
    os.makedirs(os.path.join(OUT, "prov"), exist_ok=True)
    th = json.load(open(os.path.join(SRC, "map.json"), encoding="utf-8"))
    th["p"] = [{"c": p["c"], "d": simplify(p["d"], 0.35, 1)} for p in th["p"]]
    print("th.json", dump(th, os.path.join(OUT, "th.json")))

    amp = []
    for fn in sorted(os.listdir(os.path.join(SRC, "map"))):
        if not fn.endswith(".json"):
            continue
        shutil.copy(os.path.join(SRC, "map", fn), os.path.join(OUT, "prov", fn))
        m = json.load(open(os.path.join(SRC, "map", fn), encoding="utf-8"))
        for a in m["a"]:
            d = simplify(a["d"], 0.45, 1)
            if d:
                amp.append({"c": a["c"], "d": d})
    print("amp.json", dump({"w": th["w"], "h": th["h"], "a": amp}, os.path.join(OUT, "amp.json")), len(amp), "อำเภอ")


if __name__ == "__main__":
    main()
