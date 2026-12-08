// ส่วนประกอบที่หลายหน้าใช้ร่วมกัน
import { h, icon, fmt, fmt1, fmt2, downloadPNG, downloadCSV, weekSpan } from '../util.js';
import { D, dzName } from '../data.js';
import { areaLabel } from '../ui.js';
import { tr, yr, EN } from '../i18n.js';

/** การ์ด · info = คำอธิบาย "วิธีอ่าน" (html) แสดงเมื่อกดปุ่ม (i) */
export function card({ title, ic, hint, cls = '', acts = [], body = [], info }) {
  let infoEl = null, infoBtn = null;
  if (info) {
    infoEl = h('div', { class: 'card-info', hidden: true, html: info });
    infoBtn = h('button', { class: 'info-btn', 'aria-expanded': 'false', html: `${icon('info')}${tr('วิธีอ่าน', 'How to read')}`, onclick: () => {
      infoEl.hidden = !infoEl.hidden;
      infoBtn.setAttribute('aria-expanded', String(!infoEl.hidden));
    } });
  }
  const head = h('div', { class: 'card-head' },
    h('h2', { html: `${ic ? icon(ic) : ''}<span>${title}</span>` }),
    hint ? h('span', { class: 'hint' }, hint) : '',
    h('div', { class: 'acts' }, infoBtn, acts));
  return h('section', { class: 'card ' + cls }, head, infoEl, body);
}

/** หมายเหตุใต้กราฟ (โทนเดียวกับเว็บน้ำท่วม) */
export const chartNote = () => h('p', { class: 'chart-note' });
export function setNote(el, items) {
  const t = items.filter(Boolean);
  el.innerHTML = t.length ? `${icon('alert')}<span>${t.join(' · ')}</span>` : '';
}

/** ข้อจำกัดของข้อมูล (ท้ายหน้า) */
export function limitsBox(extra = []) {
  const m = D.meta;
  const items = [
    tr('ข้อมูลจากระบบเฝ้าระวังโรค 506 (DDS) นับเฉพาะผู้ป่วยที่มารับบริการที่สถานพยาบาลและได้รับการรายงาน จึงต่ำกว่าจำนวนผู้ป่วยจริงในชุมชน',
      'Data from the 506 surveillance system (DDS) count only patients who attended a health facility and were reported, so they are lower than the true number of cases in the community.'),
    m.lag_weeks && tr(`${m.lag_weeks} สัปดาห์ล่าสุดรายงานยังเข้าไม่ครบ (แถบสีเหลืองบนกราฟ) ตัวเลขจะเพิ่มขึ้นเมื่อรายงานเข้ามาเพิ่ม จึงไม่นำมาเทียบกับค่ามัธยฐาน`,
      `Reporting for the last ${m.lag_weeks} weeks is incomplete (yellow band on charts). Numbers will rise as reports arrive, so these weeks are not compared with the median.`),
    tr(`ระบบรายงานเปลี่ยนจาก R506 เป็น DDS ในปี 2567 และครอบคลุมสถานพยาบาลมากขึ้นทุกปี ค่ามัธยฐาน ${D.nh} ปี (${m.hist_years[0]}–${m.years[4]}) ของบางโรคจึงต่ำกว่าความจริง ทำให้ปีที่เลือกดู "สูงกว่าค่ามัธยฐาน" เกินจริงได้`,
      `Reporting moved from R506 to DDS in 2024 and covers more facilities every year, so the ${D.nh}-year median (${yr(m.hist_years[0])}–${yr(m.years[4])}) of some diseases is too low and the selected year can look "above median" more than it really is.`),
    D.nh < 5 && tr(`ปี ${m.year} มีข้อมูลย้อนหลังเพียง ${D.nh} ปี (${m.hist_years.join(', ')}) ค่ามัธยฐานและช่องทางระดับประจำถิ่นจึงคำนวณจาก ${D.nh} ปี ความแม่นยำน้อยกว่าปกติ`,
      `${yr(m.year)} has only ${D.nh} years of history (${m.hist_years.map(yr).join(', ')}), so the median and endemic channel use ${D.nh} years and are less precise than usual.`),
    tr('ปี 2564–2565 อยู่ในช่วงโควิด-19 โรคทางเดินหายใจ (เช่น ไข้หวัดใหญ่) ต่ำผิดปกติ ใช้ค่ามัธยฐานของโรคกลุ่มนี้ด้วยความระวัง',
      '2021–2022 fall in the COVID-19 period, when respiratory diseases (e.g. influenza) were unusually low. Use the median for these diseases with care.'),
    tr('อัตราป่วย/อัตราตายต่อแสน ใช้ประชากรกลางปีรายอำเภอ ผู้ป่วยที่ไม่ระบุพื้นที่นับในยอดรวมแต่ไม่อยู่ในแผนที่',
      'Morbidity and mortality rates per 100,000 use mid-year district population. Cases without a known area are in the totals but not on the map.'),
    tr('นับ "ตามวันเริ่มป่วย" เหมาะดูการระบาด นับ "ตามวันรายงาน" เหมาะดูภาระงาน ตัวเลขสองแบบจึงไม่เท่ากัน',
      'Counting "by onset date" suits outbreak monitoring; counting "by report date" suits workload. The two counts therefore differ.'),
    tr('พื้นที่หรือโรคที่มีผู้ป่วยน้อย (น้อยกว่า 5 ราย) อัตราและสัดส่วนแกว่งมาก ควรดูจำนวนรายประกอบ',
      'Areas or diseases with few cases (fewer than 5) have unstable rates and proportions — read them together with case counts.'),
    ...extra,
  ];
  return h('details', { class: 'limits' },
    h('summary', { html: `${icon('alert')}${tr('ข้อจำกัดของข้อมูลและข้อควรระวังในการแปลผล', 'Data limitations and interpretation notes')} ${icon('chev', 'chev')}` }),
    h('div', { class: 'lim-body' }, h('ul', null, items.filter(Boolean).map((t) => h('li', null, t)))));
}

export const actBtn = (ic, title, onclick) => h('button', { class: 'mini-btn', title, 'aria-label': title, html: icon(ic), onclick });

/** ปุ่มบันทึกภาพของ canvas/svg ในการ์ด */
export const pngBtn = (getEl, getTitle) => actBtn('image', tr('บันทึกเป็นภาพ (PNG)', 'Save as image (PNG)'), () => {
  const el = getEl();
  if (!el) return;
  const [t, sub] = getTitle();
  downloadPNG(`${t.replace(/[\\/:*?"<>|]/g, '')}.png`, el, t, sub);
});
export const csvBtn = (name, getRows) => actBtn('sheet', tr('ดาวน์โหลดตาราง (Excel/CSV)', 'Download table (Excel/CSV)'), () => {
  const [header, rows] = getRows();
  downloadCSV(name + '.csv', header, rows);
});

export function kpi({ cls = '', ic, title, value, unit, sub, spark }) {
  return h('div', { class: 'kpi ' + cls },
    h('div', { class: 'k-top', html: `<span class="k-icon">${icon(ic)}</span><span>${title}</span>` }),
    spark ? h('div', { html: spark, style: { display: 'contents' } }) : '',
    h('div', { class: 'k-val num', html: `${value}${unit ? `<span class="k-unit">${unit}</span>` : ''}` }),
    sub ? h('div', { class: 'k-sub', html: sub }) : '');
}

/** หัวเรื่องของหน้า (อยู่นอก main ให้ตรงแนวกับแถบตัวกรอง) */
export function setHead({ crumb, crumbIc = 'activity', title, sub, tools = [], dz }) {
  const el = document.getElementById('page-top');
  el.replaceChildren(
    h('div', null,
      crumb ? h('div', { class: 'crumb', html: `${icon(crumbIc)}${crumb}` }) : '',
      h('h1', { html: title }),
      sub ? h('div', { class: 'sub' }, sub) : '',
      dz ? defLinks(dz) : ''),
    tools.length ? h('div', { class: 'tools' }, tools) : '');
}

// ---------- ลิงก์ไปเว็บสืบค้นนิยามโรค (ddscode) ตามโรคที่กรอง ----------
const DEF_SITE = 'https://ddscode.pages.dev/';
/** ชื่อไทยสำหรับค้น: ตัดข้อความในวงเล็บ เช่น "ไข้เลือดออก (DHF)" -> "ไข้เลือดออก" (แบบเดียวกับที่ ddscode ใช้จับคู่) */
const defQuery = (k) => String(D.dz.get(k)?.th || '').replace(/\([^)]*\)/g, '').trim();
export const defUrl = (k) => `${DEF_SITE}?tab=defs&q=${encodeURIComponent(defQuery(k))}`;
export function defLinks(keys) {
  const ks = keys.filter((k) => defQuery(k));
  if (!ks.length) return '';
  const a = (href, text, title) => h('a', { class: 'def-link', href, target: '_blank', rel: 'noopener', title }, text);
  // หลายโรค: ลิงก์ทีละโรคถึง 4 โรค เกินนั้นลิงก์ไปหน้านิยามโรคทั้งหมด
  const items = ks.length <= 4
    ? ks.map((k) => a(defUrl(k), dzName(k), tr(`เปิดนิยามโรค ${dzName(k)} (ระบบสืบค้นรายชื่อโรคและรหัสโรค DDS)`, `Open the case definition of ${dzName(k)} (DDS disease code lookup)`)))
    : [a(`${DEF_SITE}?tab=defs`, tr(`ดูนิยามโรคทั้งหมด (${ks.length} โรคที่เลือก)`, `All case definitions (${ks.length} selected)`), tr('ระบบสืบค้นรายชื่อโรคและรหัสโรค DDS', 'DDS disease code lookup'))];
  return h('div', { class: 'def-links' }, h('span', { class: 'def-lbl', html: `${icon('book')}${tr('นิยามโรค', 'Case definition')}:` }), items);
}

export function statusBadge(cmp, short = false) {
  if (!cmp) return '';
  const map = EN
    ? { hi: ['up', 'Above median', 'Above'], lo: ['down', 'Below median', 'Below'], eq: ['flat', 'Near median', 'Normal'] }
    : { hi: ['up', 'สูงกว่าค่ามัธยฐาน', 'สูงกว่า'], lo: ['down', 'ต่ำกว่าค่ามัธยฐาน', 'ต่ำกว่า'], eq: ['flat', 'ใกล้เคียงค่ามัธยฐาน', 'ใกล้เคียง'] };
  const [ic, long, sh] = map[cmp.status];
  const t = short ? sh : long;
  return `<span class="status ${cmp.status}">${icon(ic)}${t}</span>`;
}

export function deltaHTML(cur, prev) {
  if (prev == null) return '–';
  if (!(prev > 0)) return cur > 0 ? `<span class="delta up">${tr('ใหม่', 'New')}</span>` : '–';
  const d = ((cur - prev) / prev) * 100;
  const cls = d > 0.5 ? 'up' : d < -0.5 ? 'down' : '';
  const ic = d > 0.5 ? 'up' : d < -0.5 ? 'down' : 'flat';
  return `<span class="delta ${cls}">${icon(ic)}${d > 0 ? '+' : ''}${fmt1(d)}%</span>`;
}

export const ratioText = (r) => (r == null ? '–' : !isFinite(r) ? tr('ใหม่', 'New') : tr(`${fmt2(r)} เท่า`, `${fmt2(r)}×`));

/** ข้อความกำกับมุมมอง เช่น "ทั้งประเทศ · สัปดาห์ 1–41 ปี 2569 · ตามวันเริ่มป่วย" */
export function scopeText(s, area = s) {
  const m = D.meta;
  const [a, b] = s.w[0] === 1 && s.w[1] >= m.week_max ? [1, m.week_max] : s.w;
  return tr(`${areaLabel(area)} · สัปดาห์ ${a}–${b} (${weekSpan(m.year, a, b)}) · ตามวันและสถานที่${s.dt === 'o' ? 'เริ่มป่วย' : 'รายงาน'}`,
    `${areaLabel(area)} · weeks ${a}–${b} (${weekSpan(m.year, a, b)}) · by ${s.dt === 'o' ? 'onset' : 'report'} date & place`);
}

/** ชื่อโรคสำหรับหัวเรื่อง: ทุกโรค / 3 โรคแรก + จำนวนที่เหลือ */
function shortNames(keys, lang) {
  if (keys.length && keys.length === D.meta.diseases.length) return tr(`ทุกโรค (${keys.length} โรค)`, `All diseases (${keys.length})`);
  const names = keys.map((k) => dzName(k, lang));
  return names.length > 3 ? tr(`${names.slice(0, 2).join(' + ')} และอีก ${names.length - 2} โรค`, `${names.slice(0, 2).join(' + ')} and ${names.length - 2} more`) : names.join(' + ');
}
export const dzTitle = (keys) => shortNames(keys, 'en');
/** ชื่อโรคตามภาษาที่เลือก (ไทย = ชื่อไทย · อังกฤษ = ชื่ออังกฤษ) */
export const dzThai = (keys) => shortNames(keys, EN ? 'en' : 'th');

export function busy(el, on) {
  let b = el.querySelector(':scope > .busy');
  if (on && !b) el.append(h('div', { class: 'busy' }, h('span', { class: 'spinner' })));
  if (!on && b) b.remove();
}

export const measureName = EN
  ? { c: 'Cases', r: 'Morbidity rate per 100,000', d: 'Deaths', m: 'Mortality rate per 100,000' }
  : { c: 'จำนวนผู้ป่วย', r: 'อัตราป่วยต่อแสนประชากร', d: 'จำนวนผู้เสียชีวิต', m: 'อัตราตายต่อแสนประชากร' };

export function errorBox(e) {
  console.error(e);
  return h('div', { class: 'card' }, h('div', { class: 'empty', html: `${icon('alert')}<div>${tr('โหลดข้อมูลไม่สำเร็จ', 'Could not load data')}<br><small>${String(e.message || e)}</small></div>` }));
}

const COMP_COLORS = ['var(--series-this)', 'var(--series-last)', '#1baf7a', 'var(--series-old)', '#e87ba4', '#eda100'];
/** แถบสัดส่วน + ตาราง (คลิกเพื่อกรอง) */
export function compBlock(title, ic, labels, vals, sel, onToggle) {
  const tot = vals.reduce((a, b) => a + b, 0) || 1;
  const on = (i) => !sel.length || sel.includes(i);
  return h('div', null,
    h('div', { class: 'comp-title', html: `${icon(ic)}${title}` }),
    h('div', { class: 'comp-bar' }, labels.map((t, i) => vals[i] ? h('span', {
      style: { width: (vals[i] / tot) * 100 + '%', background: COMP_COLORS[i % COMP_COLORS.length], opacity: on(i) ? 1 : 0.3 },
      title: `${t}: ${fmt(vals[i])} ${tr('ราย', 'cases')} (${fmt2((vals[i] / tot) * 100)}%)`, onclick: () => onToggle(i),
    }) : '')),
    h('div', { class: 'comp-rows' }, labels.flatMap((t, i) => [
      h('span', { class: 'sw', style: { background: COMP_COLORS[i % COMP_COLORS.length] } }),
      h('button', { class: on(i) ? '' : 'off', onclick: () => onToggle(i) }, t),
      h('span', { class: 'n' }, fmt(vals[i])),
      h('span', { class: 'p' }, fmt2((vals[i] / tot) * 100) + '%'),
    ])));
}

export { fmt };
