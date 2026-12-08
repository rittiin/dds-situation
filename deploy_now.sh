#!/bin/bash
# อัปเดตเว็บทันที: ดึงข้อมูล -> ตรวจยอด -> build -> อัปโหลด
#
#   bash deploy_now.sh               ดึงข้อมูลใหม่ แล้วอัปโหลดขึ้น Cloudflare Pages
#   bash deploy_now.sh --no-export   ข้ามการดึงข้อมูล (แก้แค่หน้าเว็บ)
#   WEB_ROOT=/var/www/dds-situation bash deploy_now.sh
#                                    คัดลอกขึ้นเว็บเซิร์ฟเวอร์ของหน่วยงานแทน Cloudflare (เช่น *.ddc.moph.go.th)
#
# โหมดต่อฐานข้อมูลโดยตรง (ยังไม่ใช้ ตอนนี้ใช้ update_from_csv.sh) · ต้องตั้ง DB_HOST และ DB_USER
# ต่อเฉพาะเครื่องฐานข้อมูล .56 (ไม่ต่อฐานรายผู้ป่วย .55 ตามข้อตกลงของทีม)
# บนเครื่อง Airflow: รหัสผ่านฐานข้อมูลและ Cloudflare token ดึงจาก Airflow (Connection d506_dashboard / Variables)
# ถ้ายอดผู้ป่วยรวมลดลงเกิน 5% จากรอบก่อน จะหยุด ไม่แตะ data/ เดิม
set -euo pipefail
cd "$(dirname "$0")"

main() {
DSN="${DSN:-host=${DB_HOST:?ต้องตั้ง DB_HOST} port=5432 dbname=d506_dashboard user=${DB_USER:?ต้องตั้ง DB_USER}}"
PROJECT="${PAGES_PROJECT:-dds-situation}"
PYTHON="${PYTHON:-python3}"
POP_DSN="${POP_DSN:-host=${DB_HOST} port=5432 dbname=ref_d506 user=${DB_USER}}"   # ประชากรรายปี (data_population_tmb_age_new) ว่าง = ใช้ pop/*.csv
EXPORT=1
[ "${1:-}" = "--no-export" ] && EXPORT=0
step() { echo; echo "==> $*"; }

if [ "$EXPORT" = 1 ]; then
  step "ดึงข้อมูลจากฐานข้อมูล"
  if [ -z "${PGPASSWORD:-}" ] && command -v airflow >/dev/null; then
    PGPASSWORD="$(airflow connections get d506_dashboard -o json 2>/dev/null | python3 -c 'import sys,json;print(json.load(sys.stdin)[0]["password"])' || true)"
    export PGPASSWORD
  fi
  STAGE="$(pwd)/.staging"
  rm -rf "$STAGE" && mkdir -p "$STAGE"
  ARGS=(--dsn "$DSN" --out "$STAGE")
  [ -n "$POP_DSN" ] && ARGS+=(--pop-dsn "$POP_DSN")
  ( cd sql && "$PYTHON" export_all.py "${ARGS[@]}" )
  unset PGPASSWORD                     # ไม่ส่งรหัสผ่านฐานข้อมูลต่อให้โปรแกรมอื่น (rsync, wrangler)

  # ตรวจยอดทุกปีที่สร้าง เทียบรอบก่อน (ข้อมูลรูปแบบเก่าเก็บที่ data/meta.json)
  SAMPLE=$(cat data/meta.json data/*/meta.json 2>/dev/null | grep -o '"is_sample":true' | head -1 || true)
  for M in "$STAGE"/[0-9][0-9][0-9][0-9]/meta.json; do
    Y=$(basename "$(dirname "$M")")
    OLDM="data/$Y/meta.json"
    [ -f "$OLDM" ] || { [ -f data/meta.json ] && grep -q "\"year\":$Y" data/meta.json && OLDM=data/meta.json; }
    OLD=$(grep -o '"grand_total":[0-9]*' "$OLDM" 2>/dev/null | cut -d: -f2 || true)
    NEW=$(grep -o '"grand_total":[0-9]*' "$M" | cut -d: -f2)
    echo "ผู้ป่วยรวมปี $Y ${OLD:-ไม่มีข้อมูลเดิม} -> $NEW"
    if [ -n "${OLD:-}" ] && [ -z "$SAMPLE" ] && [ "$NEW" -lt $(( OLD * 95 / 100 )) ]; then
      echo "ยอดผู้ป่วยปี $Y ลดลงผิดปกติ จึงไม่อัปเดต data/ (ตรวจฐานข้อมูลก่อน)"
      exit 1
    fi
  done
  # ข้อมูลตัวอย่าง และข้อมูลรูปแบบเก่า (ไม่มีโฟลเดอร์ปี) ลบทิ้ง ไม่ให้ไฟล์ค้าง
  [ -n "$SAMPLE" ] && find data -mindepth 1 -maxdepth 1 ! -name geo -exec rm -rf {} +
  rm -rf data/meta.json data/dz data/ov data/tb data/dv data/pf
  for D in "$STAGE"/[0-9][0-9][0-9][0-9]; do
    rsync -a --delete "$D"/ "data/$(basename "$D")"/
  done
  ( cd sql && "$PYTHON" export_all.py --reindex ../data )
  rm -rf "$STAGE"
fi

step "สร้าง dist/"
bash build.sh

if [ -n "${WEB_ROOT:-}" ]; then
  step "คัดลอกขึ้นเว็บเซิร์ฟเวอร์ $WEB_ROOT"
  # กันพิมพ์ผิดแล้วลบไฟล์ทั้งเครื่อง: ต้องเป็นโฟลเดอร์ที่มีอยู่แล้ว และไม่ใช่ / หรือโฟลเดอร์บ้าน
  case "$(cd "$WEB_ROOT" 2>/dev/null && pwd)" in
    ""|/|"$HOME"|/home|/var|/var/www|/usr|/etc) echo "WEB_ROOT=$WEB_ROOT ไม่ปลอดภัยหรือไม่มีอยู่ หยุด"; exit 1 ;;
  esac
  rsync -a --delete dist/ "$WEB_ROOT"/
else
  step "อัปโหลดขึ้น https://$PROJECT.pages.dev"
  if [ -z "${CLOUDFLARE_API_TOKEN:-}" ] && command -v airflow >/dev/null; then
    CLOUDFLARE_API_TOKEN="$(airflow variables get cloudflare_api_token 2>/dev/null)"
    CLOUDFLARE_ACCOUNT_ID="$(airflow variables get cloudflare_account_id 2>/dev/null)"
    export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
  fi
  export NVM_DIR="$HOME/.nvm"
  # shellcheck disable=SC1091
  [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
  npx --yes wrangler@3 pages deploy dist --project-name "$PROJECT" --branch main --commit-dirty=true
fi
step "เสร็จแล้ว · ปีที่มี: $(grep -o '"y":[0-9]*' data/years.json | cut -d: -f2 | tr '\n' ' ')"
}
main "$@"
exit
