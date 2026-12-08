#!/bin/bash
# อัปเดตเว็บจากไฟล์ที่ export จากฐานข้อมูล (CSV / Excel) · ไม่ต่อฐานข้อมูล
#
#   bash update_from_csv.sh input/d506_food.csv                  สร้างข้อมูล + build ลง dist/ (ดูในเครื่องได้)
#   WEB_ROOT=/var/www/dds bash update_from_csv.sh input/d506_food.csv
#                                                                + คัดลอก dist/ ขึ้นโฟลเดอร์เว็บของเซิร์ฟเวอร์หน่วยงาน
#   bash update_from_csv.sh input/d506_food.csv --deploy         + อัปโหลดขึ้น Cloudflare Pages (ต้อง wrangler login)
#
# ไฟล์ที่อ่าน (วางในโฟลเดอร์เดียวกับไฟล์ d506_food)
#   d506_food.csv(.gz)          จำเป็น · ตาราง d506_dashboard.d506_food
#   d506_village_w_d.csv(.gz)   ไม่บังคับ · มีแล้วทำรายตำบล/หมู่บ้าน และพีระมิดอายุ-เพศ ให้เอง
#   population.xlsx หรือ .csv   ไม่บังคับ · ประชากรกลางปีรายปี (ไม่มี = pop/pop - 2568.csv) · ระบุเองได้ด้วย POP=...
#
# ถ้ายอดผู้ป่วยรวมลดลงเกิน 5% จากรอบก่อน จะหยุด ไม่แตะ data/ เดิม
set -euo pipefail
cd "$(dirname "$0")"

CSV="${1:-}"
DEPLOY=0
[ "${2:-}" = "--deploy" ] && DEPLOY=1
[ -n "$CSV" ] && [ -f "$CSV" ] || { echo "ใช้: bash update_from_csv.sh <ไฟล์ d506_food.csv> [--deploy]"; exit 1; }
CSV="$(cd "$(dirname "$CSV")" && pwd)/$(basename "$CSV")"
IN="$(dirname "$CSV")"
PROJECT="${PAGES_PROJECT:-dds-situation}"
PYTHON="${PYTHON:-python3}"
abs() { echo "$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; }
step() { echo; echo "==> $*"; }

"$PYTHON" -c 'import sys; sys.exit(sys.version_info < (3, 9))' || { echo "ต้องใช้ Python 3.9 ขึ้นไป"; exit 1; }

STAGE="$(pwd)/.staging"
rm -rf "$STAGE" && mkdir -p "$STAGE"
ARGS=(--csv "$CSV" --out "$STAGE")

# ประชากร: ระบุ POP=... หรือหา population.xlsx / population.csv ในโฟลเดอร์เดียวกัน · Excel แปลงเป็น CSV รายอำเภอก่อน
POPF="${POP:-}"
if [ -z "$POPF" ]; then
  for P in "$IN/population.xlsx" "$IN/population.csv"; do [ -f "$P" ] && { POPF="$P"; break; }; done
fi
if [ -n "$POPF" ]; then
  [ -f "$POPF" ] || { echo "ไม่พบไฟล์ประชากร $POPF"; exit 1; }
  POPF="$(abs "$POPF")"
  if [[ "$POPF" == *.xlsx ]]; then
    step "แปลงไฟล์ประชากร $(basename "$POPF") เป็น CSV"
    "$PYTHON" sql/pop_xlsx_to_csv.py "$POPF" "$STAGE/population.csv"
    POPF="$STAGE/population.csv"
  fi
  ARGS+=(--pop "$POPF")
  echo "ใช้ประชากร: $(basename "$POPF")"
fi

# ข้อมูลรายตำบล/หมู่ และเพศ
for V in "${VILLAGE:-}" "$IN/d506_village_w_d.csv" "$IN/d506_village_w_d.csv.gz"; do
  if [ -n "$V" ] && [ -f "$V" ]; then ARGS+=(--village "$(abs "$V")"); echo "ใช้ข้อมูลรายตำบล: $(basename "$V")"; break; fi
done

step "อ่าน $(basename "$CSV")"
( cd sql && "$PYTHON" export_all.py "${ARGS[@]}" )

# ตรวจยอดเทียบรอบก่อน (ข้ามถ้าข้อมูลเดิมเป็นข้อมูลจำลอง)
SAMPLE=$(cat data/*/meta.json 2>/dev/null | grep -o '"is_sample":true' | head -1 || true)
for M in "$STAGE"/[0-9][0-9][0-9][0-9]/meta.json; do
  Y=$(basename "$(dirname "$M")")
  OLD=$(grep -o '"grand_total":[0-9]*' "data/$Y/meta.json" 2>/dev/null | cut -d: -f2 || true)
  NEW=$(grep -o '"grand_total":[0-9]*' "$M" | cut -d: -f2)
  echo "ผู้ป่วยรวมปี $Y ${OLD:-ไม่มีข้อมูลเดิม} -> $NEW"
  if [ -n "${OLD:-}" ] && [ -z "$SAMPLE" ] && [ "$NEW" -lt $(( OLD * 95 / 100 )) ]; then
    echo "ยอดผู้ป่วยลดลงผิดปกติ จึงไม่อัปเดต (ตรวจไฟล์ CSV ก่อน)"; exit 1
  fi
done

step "แทนข้อมูลเดิม"
# ข้อมูลจำลองเดิมลบทั้งหมด (ทุกปี) ไม่ให้ปีจำลองค้างปนกับข้อมูลจริง
[ -n "$SAMPLE" ] && find data -mindepth 1 -maxdepth 1 -type d -name '[0-9][0-9][0-9][0-9]' -exec rm -rf {} +
for D in "$STAGE"/[0-9][0-9][0-9][0-9]; do
  rsync -a --delete "$D"/ "data/$(basename "$D")"/
done
( cd sql && "$PYTHON" export_all.py --reindex ../data )
rm -rf "$STAGE"

step "สร้าง dist/"
bash build.sh

if [ -n "${WEB_ROOT:-}" ]; then
  step "คัดลอกขึ้นเว็บเซิร์ฟเวอร์ $WEB_ROOT"
  # กันพิมพ์ผิดแล้วลบไฟล์ทั้งเครื่อง: ต้องเป็นโฟลเดอร์ที่มีอยู่แล้ว และไม่ใช่ / หรือโฟลเดอร์ระบบ
  case "$(cd "$WEB_ROOT" 2>/dev/null && pwd)" in
    ""|/|"$HOME"|/home|/var|/var/www|/usr|/etc) echo "WEB_ROOT=$WEB_ROOT ไม่ปลอดภัยหรือไม่มีอยู่ หยุด"; exit 1 ;;
  esac
  rsync -a --delete dist/ "$WEB_ROOT"/
  echo "เสร็จ · เว็บอยู่ที่ $WEB_ROOT"
elif [ "$DEPLOY" = 1 ]; then
  step "อัปโหลดขึ้น https://$PROJECT.pages.dev"
  export NVM_DIR="$HOME/.nvm"
  # shellcheck disable=SC1091
  [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
  npx --yes wrangler@3 pages deploy dist --project-name "$PROJECT" --branch main --commit-dirty=true
else
  echo; echo "ดูในเครื่อง: cd dist && python3 -m http.server 8080 แล้วเปิด http://localhost:8080"
  echo "ขึ้นเซิร์ฟเวอร์หน่วยงาน: WEB_ROOT=<โฟลเดอร์เว็บ> bash update_from_csv.sh ... · ขึ้น Cloudflare: เติม --deploy"
fi
