#!/bin/bash
# รวมเฉพาะไฟล์ที่เว็บใช้ลง dist/ (เว็บ static ล้วน วางบนเว็บเซิร์ฟเวอร์ใดก็ได้ · nginx/Apache ดู deploy/ · Cloudflare ใช้ _headers)
#   ./build.sh            สร้าง dist/
#   ./build.sh deploy     สร้าง dist/ แล้วอัปโหลดขึ้น Cloudflare Pages ด้วย wrangler
set -euo pipefail
cd "$(dirname "$0")"

PROJECT="${PAGES_PROJECT:-dds-situation}"

[ -f data/years.json ] || [ -f data/meta.json ] || { echo "ยังไม่มีข้อมูลใน data/: รัน sql/export_all.py ก่อน"; exit 1; }
rm -rf dist
mkdir -p dist
# ข้อมูลขึ้นเว็บเฉพาะ JSON (กันไฟล์อื่น เช่น CSV/Excel ที่วางไว้ใน data/ หลุดขึ้นเว็บ)
rsync -a --exclude '.DS_Store' index.html assets _headers dist/
rsync -a --include '*/' --include '*.json' --exclude '*' data dist/
# เซิร์ฟเวอร์ Apache: HTACCESS=1 คัดลอกไฟล์ตั้งค่าส่วนหัว/แคช (nginx ดู deploy/nginx.conf.example · Cloudflare ใช้ _headers)
[ "${HTACCESS:-}" = 1 ] && cp deploy/apache.htaccess dist/.htaccess

echo "สร้าง dist/ แล้ว: $(find dist -type f | wc -l | tr -d ' ') ไฟล์, $(du -sh dist | cut -f1)"

if [ "${1:-}" = "deploy" ]; then
  npx --yes wrangler@3 pages deploy dist --project-name "$PROJECT" --branch main --commit-dirty=true
fi
