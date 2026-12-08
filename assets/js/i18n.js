// สองภาษา: ไทย (ค่าเริ่มต้น) / อังกฤษ · เลือกแล้วจำไว้ในเครื่อง เปลี่ยนภาษาแล้วโหลดหน้าใหม่ (ทุกข้อความสร้างใหม่ตามภาษา)
const KEY = 'dds-lang';

function initial() {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'th' || v === 'en') return v;
  } catch (e) { /* ไม่มีที่เก็บ */ }
  return 'th';                      // เปิดครั้งแรกเป็นภาษาไทย
}

export const LANG = initial();
export const EN = LANG === 'en';
document.documentElement.lang = LANG;

export function setLang(l) {
  try { localStorage.setItem(KEY, l); } catch (e) { /* ไม่มีที่เก็บ: ใช้ได้เฉพาะรอบนี้ */ }
  location.reload();
}

/** ข้อความตามภาษา: tr('ไทย', 'English') */
export const tr = (th, en) => (EN ? en : th);

/** ปีสำหรับแสดง: ไทย = พ.ศ. · อังกฤษ = ค.ศ. (ข้อมูลภายในเก็บเป็น พ.ศ.) */
export const yr = (be) => (EN && be > 2400 ? be - 543 : be);

/** ชื่อพื้นที่ตามภาษา (meta.areas.prov/amp มี n = ไทย, ne = อังกฤษ) */
export const nm = (o) => (o ? (EN && o.ne ? o.ne : o.n) : '');

// ค่าในข้อมูลที่เป็นภาษาไทย -> อังกฤษ
const DICT = {
  'ไม่ระบุ': 'Unknown', 'ไม่ทราบ': 'Unknown', 'ไม่ระบุอำเภอ': 'Unknown district', 'ไม่ระบุจังหวัด': 'Unknown province',
  'ไม่ระบุตำบล': 'Unknown subdistrict', 'ทั้งประเทศ': 'Thailand',
  'ชาย': 'Male', 'หญิง': 'Female',
  'ไทย': 'Thai', 'พม่า ลาว กัมพูชา': 'Myanmar, Lao, Cambodian', 'อื่นๆ': 'Other', 'อื่น ๆ': 'Other',
  'ไม่ติดชายแดน': 'Non-border', 'ชายแดนพม่า': 'Myanmar border', 'ชายแดนลาว': 'Lao border', 'ชายแดนกัมพูชา': 'Cambodia border',
  'ชายแดนมาเลเซีย': 'Malaysia border', 'ชายแดนลาวและพม่า': 'Lao & Myanmar border', 'ชายแดนกัมพูชาและลาว': 'Cambodia & Lao border',
  'ตามวันและสถานที่เริ่มป่วย': 'By onset date & place', 'ตามวันและสถานที่รายงาน': 'By report date & place',
  // กลุ่มโรค
  'กลุ่มโรคติดเชื้อจากการสัมผัส': 'Contact-transmitted infections', 'กลุ่มโรคติดเชื้อที่นำโดยแมลง': 'Vector-borne diseases',
  'กลุ่มโรคติดเชื้อที่ป้องกันได้ด้วยวัคซีน': 'Vaccine-preventable diseases', 'กลุ่มโรคติดเชื้อระบบทางเดินหายใจ': 'Respiratory infections',
  'กลุ่มโรคติดเชื้อระบบประสาทส่วนกลาง': 'Central nervous system infections', 'กลุ่มโรคติดต่อทางเพศสัมพันธ์': 'Sexually transmitted infections',
  'กลุ่มโรคระบบทางเดินอาหารและน้ำ': 'Food- and waterborne diseases', 'กลุ่มโรคอื่นๆ': 'Other diseases',
  'โรคติดต่อจากสัตว์สู่คน': 'Zoonoses', 'โรคติดต่อทางระบบหายใจ': 'Respiratory diseases', 'โรคติดต่อทางอาหารและน้ำ': 'Food- and waterborne diseases',
  'โรคติดต่อทางเพศสัมพันธ์': 'Sexually transmitted infections', 'โรคติดต่อที่ป้องกันได้ด้วยวัคซีน': 'Vaccine-preventable diseases',
  'โรคติดต่อนำโดยแมลง': 'Vector-borne diseases', 'โรคติดต่ออื่น ๆ': 'Other communicable diseases',
  // ประเภทสถานพยาบาล
  'โรงพยาบาลส่งเสริมสุขภาพตำบล': 'Subdistrict health promoting hospital', 'โรงพยาบาลชุมชน': 'Community hospital',
  'โรงพยาบาลทั่วไป': 'General hospital', 'โรงพยาบาลศูนย์': 'Regional hospital', 'โรงพยาบาลเอกชน': 'Private hospital',
  'คลินิก/อื่น ๆ': 'Clinic / other', 'คลินิกเอกชน': 'Private clinic', 'โรงพยาบาลมหาวิทยาลัย': 'University hospital',
  'สถานีอนามัย': 'Health centre', 'ศูนย์สุขภาพชุมชน': 'Community health centre', 'โรงพยาบาลสังกัดกระทรวงกลาโหม': 'Military hospital',
  // ระยะเวลา
  'วันเดียวกัน': 'Same day', '1 วัน': '1 day', '2 วัน': '2 days', '3 วัน': '3 days', '4–7 วัน': '4–7 days',
  '8–14 วัน': '8–14 days', '15 วันขึ้นไป': '15+ days',
};

/** แปลค่าจากข้อมูล (เพศ สัญชาติ กลุ่มโรค เขตสุขภาพ ชายแดน ฯลฯ) · ไม่รู้จัก = คืนค่าเดิม */
export function tv(v) {
  if (!EN || v == null) return v;
  const s = String(v);
  if (DICT[s]) return DICT[s];
  let m = s.match(/^เขตสุขภาพ(?:ที่)?\s*(\d+)$/);
  if (m) return `Health Region ${m[1]}`;
  m = s.match(/^เขต\s*(\d+)$/);
  if (m) return `Region ${m[1]}`;
  if (/^[^ก-๙]*$/.test(s)) return s;            // ไม่มีอักษรไทย (OPD, 0-4, 60+)
  return s;
}

/** ชื่อเขตสุขภาพจากลำดับ */
export const zoneName = (z) => tv(z);

export const MONTHS = EN
  ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  : ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const LOCALE = EN ? 'en-GB' : 'th-TH';
