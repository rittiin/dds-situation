// หน้า "รายวัน/รายสัปดาห์": กราฟรายวัน-รายสัปดาห์, รายโรคแจกแจงรายวัน/สัปดาห์,
// เปรียบเทียบรายสัปดาห์รายพื้นที่, ผู้ป่วยรายจังหวัดแยกรายโรค
import { h, icon, fmt, fmt1, fmt2, fmtRate, rate, pct, median, weekDates, weekLabel, scaleFor, classOf, showTip, moveTip, hideTip, ttRow, weekSpan } from '../util.js';
import { D, loadDiseases, compile, aggregate, units, sumIdx, dzName, areaKey, loadDaily, loadOv, loadOvProv, completeWeek } from '../data.js';

const ampCache = new Map();
async function loadOvAmp(dt, prov) {
  const id = `${dt}/${prov}`;
  if (!ampCache.has(id)) ampCache.set(id, fetch(`data/ov/${dt}/amp/${prov}.json?v=${encodeURIComponent(D.meta.generated)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return ampCache.get(id);
}
import * as st from '../state.js';
import { epiBars } from '../charts.js';
import { seg, areaSelects, filterBar as fb, areaLabel } from '../ui.js';
import { card, csvBtn, pngBtn, setHead, busy, errorBox, chartNote, setNote, limitsBox, statusBadge, ratioText, deltaHTML, dzTitle, dzThai } from './common.js';
import { MONTHS } from '../i18n.js';

let el = {};
let token = 0;
let mode = 'd';            // d = รายวัน, w = รายสัปดาห์
let cmpWeek = 0;           // สัปดาห์ที่ใช้เทียบ (0 = สัปดาห์ล่าสุดที่รายงานครบ)
let pdMode = 'range';      // ตารางจังหวัด x โรค: range = สะสมตามช่วง, week = สัปดาห์ที่เลือก
const pdOpen = new Set();  // จังหวัดที่กดขยายดูรายอำเภอ
const DAY = 864e5;

export const filter = { dz: true, week: true, dt: true };

export function filterBar(s) {
  const area = areaSelects(s, (p) => st.set(p));
  area.lastChild.remove();                       // หน้านี้สรุประดับจังหวัดเป็นอย่างต่ำ
  fb({ ...filter, areaEl: area, onReset: () => st.reset(['dz', 'zone', 'prov', 'amp', 'w', 'dt']) });
}

const doyDate = (doy) => new Date(Date.UTC(D.meta.year - 543, 0, doy));
const dLabel = (doy) => { const d = doyDate(doy); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const weekDoys = (w) => {
  const [a, b] = weekDates(D.meta.year, w);
  const j = Date.UTC(D.meta.year - 543, 0, 1);
  return [Math.round((a - j) / DAY) + 1, Math.round((b - j) / DAY) + 1];
};

export function mount(main) {
  el = {};
  el.curveCtl = h('div');
  el.stats = h('div', { class: 'access' });
  el.curve = h('canvas', { 'aria-label': 'กราฟผู้ป่วยรายวัน' });
  el.curveLegend = h('div', { class: 'legend' });
  el.curveNote = chartNote();
  el.dzTbl = h('div', { class: 'tbl-wrap' });
  el.dzNote = chartNote();
  el.cmpCtl = h('div', { class: 'week-pick' });
  el.cmpTbl = h('div', { class: 'tbl-wrap' });
  el.cmpNote = chartNote();
  el.pdCtl = h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } });
  el.pdTbl = h('div', { class: 'tbl-wrap', style: { maxHeight: '620px' } });
  el.pdNote = chartNote();
  main.replaceChildren(
    h('div', { class: 'grid' },
      card({
        title: 'ผู้ป่วยรายวัน / รายสัปดาห์', ic: 'calendar', cls: 's12',
        info: `<ul><li><b>รายวัน</b> = ผู้ป่วยตามวันเริ่มป่วย แท่งสีน้ำเงิน · เส้นส้ม = ค่าเฉลี่ย 7 วันย้อนหลัง ช่วยลดความแกว่งของวันหยุด/วันทำการ</li>
          <li><b>รายสัปดาห์</b> = สัปดาห์ระบาดวิทยา (อาทิตย์–เสาร์) · แท่งสีจาง = ช่วงที่รายงานยังเข้าไม่ครบ ตัวเลขจะเพิ่มขึ้นอีก</li>
          <li>ดูแนวโน้มจากเส้นค่าเฉลี่ย ไม่ใช่จากแท่งวันล่าสุด</li></ul>`,
        acts: [el.curveCtl, pngBtn(() => el.curve, () => [`ผู้ป่วย${mode === 'd' ? 'รายวัน' : 'รายสัปดาห์'} ${dzTitle(st.get().dz)}`, areaLabel(st.get())]), csvBtn('ผู้ป่วยรายวัน', () => curveCSV())],
        body: [el.stats, el.curveLegend, h('div', { class: 'chart-box tall' }, el.curve), el.curveNote],
      })),
    h('div', { class: 'grid' },
      card({
        title: 'ข้อมูลรายโรค แจกแจงรายวัน/รายสัปดาห์', ic: 'virus', cls: 's12',
        info: `ทุกโรคในพื้นที่ที่เลือก ช่วงล่าสุด (14 วัน หรือ 12 สัปดาห์) สีเข้ม = มากเมื่อเทียบกับวัน/สัปดาห์อื่นของโรคเดียวกัน · คลิกชื่อโรคเพื่อเลือกโรคนั้น`,
        acts: [csvBtn('รายโรคแจกแจง', () => dzCSV())],
        body: [el.dzTbl, el.dzNote],
      })),
    h('div', { class: 'grid' },
      card({
        title: 'เปรียบเทียบรายสัปดาห์ · รายพื้นที่', ic: 'grid', cls: 's12',
        info: `<ul><li>เทียบผู้ป่วยของสัปดาห์ที่เลือกกับสัปดาห์ก่อนหน้า และกับค่ามัธยฐาน ${D.nh} ปีของสัปดาห์เดียวกัน ในแต่ละพื้นที่</li>
          <li><b>สถานะ</b>: ≥ 1.2 เท่าของค่ามัธยฐาน (และ ≥ 2 ราย) = สูงกว่า · ใช้คัดพื้นที่ที่ควรติดตามในสัปดาห์นี้</li>
          <li>สัปดาห์ที่รายงานยังไม่ครบ ตัวเลขจะต่ำกว่าจริง ควรเลือกสัปดาห์ที่ครบแล้ว</li></ul>`,
        acts: [el.cmpCtl, csvBtn('เปรียบเทียบรายสัปดาห์รายพื้นที่', () => cmpCSV())],
        body: [el.cmpTbl, el.cmpNote],
      })),
    h('div', { class: 'grid' },
      card({
        title: 'ผู้ป่วยรายจังหวัด แยกรายโรค', ic: 'layers', cls: 's12',
        info: `<ul><li>แถว = จังหวัด คอลัมน์ = โรค · สีเข้ม = มากเมื่อเทียบจังหวัดอื่นในโรคเดียวกัน</li>
          <li><b>จุดดำ</b> = สัปดาห์ล่าสุดที่รายงานครบ ผู้ป่วย ≥ 2 ราย และสูงกว่าค่ามัธยฐาน ${D.nh} ปีของสัปดาห์เดียวกัน</li>
          <li>คลิกชื่อจังหวัดเพื่อกรอง · เลือกกลุ่มโรคที่ตัวกรองด้านบนเพื่อดูเฉพาะกลุ่ม</li></ul>`,
        acts: [el.pdCtl, csvBtn('ผู้ป่วยรายจังหวัดแยกรายโรค', () => pdCSV())],
        body: [el.pdTbl, el.pdNote],
      })),
    limitsBox(['ข้อมูลรายวันนับจากรายงานรายผู้ป่วยที่ยืนยันแล้ว ตามวันเริ่มป่วย ยอดอาจต่างจากยอดรายสัปดาห์เล็กน้อย',
      'วันล่าสุดมีรายงานเข้าน้อยเสมอ (รายงานล่าช้า) อย่าตีความว่าผู้ป่วยลดลง']));
}

let lastCurve = null, lastDz = null, lastCmp = null, lastPd = null;

export async function update(s) {
  const my = ++token;
  const m = D.meta;
  setHead({ crumb: 'รายวัน/รายสัปดาห์', crumbIc: 'calendar', title: `ผู้ป่วยรายวัน/รายสัปดาห์ <span class="dzname">${dzThai(s.dz)}</span>`,
    sub: `${areaLabel({ ...s, amp: '' })} · สัปดาห์ ${s.w[0]}–${s.w[1]} (${weekSpan(m.year, s.w[0], s.w[1])})` , dz: s.dz });
  const key = areaKey({ ...s, amp: '' });
  const boxes = [el.curve.closest('.card'), el.dzTbl.closest('.card'), el.cmpTbl.closest('.card'), el.pdTbl.closest('.card')];
  boxes.forEach((b) => busy(b, true));
  // แต่ละส่วนวาดแยกกัน: ส่วนใดผิดพลาด ส่วนอื่นยังแสดงได้ และขึ้นข้อความในส่วนนั้น
  const safe = (box, target, fn) => {
    try { fn(); } catch (e) { console.error(e); target.replaceChildren(errorBox(e)); }
    busy(box, false);
  };
  let dv = null, ov = null, prov = null;
  try {
    [dv, ov, prov] = await Promise.all([loadDaily(key), loadOv(s.dt, key), loadOvProv(s.dt)]);
  } catch (e) { console.error(e); }
  if (my !== token) return;
  safe(boxes[0], el.stats, () => drawCurve(s, dv, ov));
  safe(boxes[1], el.dzTbl, () => drawDzTable(s, dv, ov));
  safe(boxes[3], el.pdTbl, () => drawProvDz(s, prov));
  try {
    const sets = await loadDiseases(s.dt, s.dz);
    if (my !== token) return;
    safe(boxes[2], el.cmpTbl, () => drawCompare(s, sets));
  } catch (e) { el.cmpTbl.replaceChildren(errorBox(e)); busy(boxes[2], false); }
}

// ---------- 1) กราฟรายวัน/รายสัปดาห์ ----------
/** ค่ามัธยฐาน 5 ปีรายสัปดาห์ (รวมโรคที่เลือกในแต่ละปีก่อน แล้วหาค่ากลาง) */
function weeklyMedian(s, ov) {
  if (!ov) return null;
  const out = new Float64Array(54);
  let any = false;
  for (let w = 1; w <= 53; w++) {
    const ys = [0, 0, 0, 0, 0];
    for (const k of s.dz) { const x = ov[k]; if (x) for (let y = 0; y < 5; y++) ys[y] += x[2 + y][w] || 0; }
    out[w] = median(ys.slice(0, D.nh));
    if (out[w]) any = true;
  }
  return any ? out : null;
}

function drawCurve(s, dv, ov) {
  const m = D.meta;
  if (mode === 'd' && !dv) mode = 'w';
  el.curveCtl.replaceChildren(seg([['d', 'รายวัน'], ['w', 'รายสัปดาห์']], mode, (v) => { mode = v; update(st.get()); }, 'ความละเอียด'));
  let labels, values, ma = null, inc = null, titles, medLine = null;
  if (mode === 'd') {
    const [a] = weekDoys(s.w[0]);
    const end = Math.min(dv.n, weekDoys(Math.min(s.w[1], m.week_max))[1]);
    const days = [];
    for (let d = Math.max(1, a); d <= end; d++) days.push(d);
    const sum = (d) => s.dz.reduce((t, k) => t + (dv.dz[k]?.[d] || 0), 0);
    values = days.map(sum);
    ma = days.map((d) => { let t = 0, n = 0; for (let x = d - 6; x <= d; x++) if (x >= 1) { t += sum(x); n++; } return n ? t / n : null; });
    labels = days.map(dLabel);
    const wm = weeklyMedian(s, ov);
    if (wm) {
      const j0 = new Date(Date.UTC(m.year - 543, 0, 1)).getUTCDay();          // วันในสัปดาห์ของ 1 ม.ค.
      const mid = (w) => (w - 1) * 7 + 4 - j0;                                // วันที่ของปี ณ กลางสัปดาห์ (พุธ)
      medLine = days.map((d) => {
        const w = Math.max(1, Math.min(53, Math.floor((d - 1 + j0) / 7) + 1));
        const w2 = d >= mid(w) ? Math.min(53, w + 1) : Math.max(1, w - 1);
        const a = mid(w), b = mid(w2);
        const t = b === a ? 0 : (d - a) / (b - a);
        return (wm[w] * (1 - t) + wm[w2] * t) / 7;
      });
    }
    titles = (i) => `${dLabel(days[i])} ${m.year} · สัปดาห์ที่ ${Math.ceil((days[i] + new Date(Date.UTC(m.year - 543, 0, 1)).getUTCDay()) / 7)}`;
    const past = m.current === false;            // ปีที่ผ่านมาแล้ว รายงานครบ ไม่มีช่วงล่าช้า
    inc = past ? -1 : days.findIndex((d) => d > dv.n - 14);
    if (inc < 0) inc = null;
    const last7 = days.slice(-7).reduce((t, d) => t + sum(d), 0), prev7 = days.slice(-14, -7).reduce((t, d) => t + sum(d), 0);
    const ref7 = days.slice(-21, -14).reduce((t, d) => t + sum(d), 0), ref14 = days.slice(-28, -21).reduce((t, d) => t + sum(d), 0);
    el.stats.replaceChildren(
      stat('calendar', `7 วันล่าสุด (${dLabel(days[Math.max(0, days.length - 7)])}–${dLabel(days[days.length - 1])})`, fmt(last7), past ? 'ราย' : 'ยังรายงานไม่ครบ'),
      stat('calendar', '7 วันก่อนหน้า', fmt(prev7), prev7 ? `เทียบ 7 วันก่อนนั้น ${deltaHTML(prev7, ref7)}` : ''),
      stat('up', 'วันที่ผู้ป่วยมากที่สุดในช่วงนี้', (() => { let bi = 0; values.forEach((v, i) => { if (v > values[bi]) bi = i; }); return `${labels[bi]} · ${fmt(values[bi])}`; })(), 'ราย'));
    lastCurve = { head: ['วันที่', 'ผู้ป่วย', 'ค่าเฉลี่ย 7 วัน'], rows: days.map((d, i) => [doyDate(d).toISOString().slice(0, 10), values[i], ma[i]?.toFixed(1) ?? '']) };
    el.curveLegend.innerHTML = `<span style="color:var(--series-this)"><i class="box"></i>ผู้ป่วยรายวัน</span><span style="color:var(--series-last)"><i></i>ค่าเฉลี่ย 7 วัน</span>${medLine ? `<span><i class="dash"></i>ค่ามัธยฐาน ${D.nh} ปี (เฉลี่ยต่อวัน)</span>` : ''}${past ? '' : '<span><i class="box" style="background:var(--accent-line)"></i>14 วันล่าสุด รายงานยังไม่ครบ</span>'}`;
    setNote(el.curveNote, ['ตามวันเริ่มป่วย จากรายงานรายผู้ป่วย', `ข้อมูลถึง ${dLabel(dv.n)} ${m.year}`, past ? '' : '14 วันล่าสุดมีรายงานล่าช้า ตัวเลขจะเพิ่มขึ้นอีก',
      medLine ? `ค่ามัธยฐาน ${D.nh} ปีมีเฉพาะรายสัปดาห์ จึงแสดงเป็นค่าเฉลี่ยต่อวัน (รายสัปดาห์ ÷ 7) ให้เทียบกับเส้นค่าเฉลี่ย 7 วัน` : '']);
  } else {
    const W = Math.min(s.w[1], m.week_max);
    const weeks = []; for (let w = s.w[0]; w <= W; w++) weeks.push(w);
    values = weeks.map((w) => s.dz.reduce((t, k) => t + (ov?.[k]?.[0]?.[w] || 0), 0));
    labels = weeks.map(String);
    const wm = weeklyMedian(s, ov);
    if (wm) medLine = weeks.map((w) => wm[w]);
    titles = (i) => `สัปดาห์ที่ ${weeks[i]} · ${weekLabel(m.year, weeks[i])}`;
    inc = weeks.findIndex((w) => w > completeWeek());
    if (inc < 0) inc = null;
    const E = completeWeek();
    const v = (w) => s.dz.reduce((t, k) => t + (ov?.[k]?.[0]?.[w] || 0), 0);
    el.stats.replaceChildren(
      stat('calendar', `สัปดาห์ที่ ${E}${m.lag_weeks ? ' (ล่าสุดที่ครบ)' : ''}`, fmt(v(E)), weekLabel(m.year, E)),
      stat('calendar', `สัปดาห์ที่ ${E - 1}`, fmt(v(E - 1)), `เปลี่ยนแปลง ${deltaHTML(v(E), v(E - 1))}`),
      stat('up', `สะสมสัปดาห์ ${s.w[0]}–${W}`, fmt(values.reduce((a, b) => a + b, 0)), 'ราย'));
    lastCurve = { head: ['สัปดาห์', 'ช่วงวันที่', 'ผู้ป่วย'], rows: weeks.map((w, i) => [w, weekLabel(m.year, w), values[i]]) };
    el.curveLegend.innerHTML = `<span style="color:var(--series-this)"><i class="box"></i>ผู้ป่วยรายสัปดาห์</span>${medLine ? `<span><i class="dash"></i>ค่ามัธยฐาน ${D.nh} ปี (${m.hist_years[0]}–${m.years[4]})</span>` : ''}${m.lag_weeks ? `<span><i class="box" style="background:var(--accent-line)"></i>${m.lag_weeks} สัปดาห์ล่าสุด รายงานยังไม่ครบ</span>` : ''}`;
    setNote(el.curveNote, [`สัปดาห์ระบาดวิทยา (อาทิตย์–เสาร์) · ตามวันและสถานที่${s.dt === 'o' ? 'เริ่มป่วย' : 'รายงาน'}`, dv ? '' : 'ยังไม่มีข้อมูลรายวัน']);
  }
  epiBars(el.curve, { labels, values, ma, maLabel: 'ค่าเฉลี่ย 7 วัน', med: medLine, medLabel: mode === 'd' ? `ค่ามัธยฐาน ${D.nh} ปี (เฉลี่ยต่อวัน)` : `ค่ามัธยฐาน ${D.nh} ปี`, inc, title: titles, barLabel: mode === 'd' ? 'ผู้ป่วยรายวัน' : 'ผู้ป่วยรายสัปดาห์' });
  if (medLine) lastCurve.rows.forEach((row, i) => row.push(medLine[i] != null ? (+medLine[i]).toFixed(1) : ''));
  if (medLine) lastCurve.head.push(`ค่ามัธยฐาน ${D.nh} ปี`);
}
function stat(ic, t, v, d) {
  return h('div', { class: 'stat' }, h('div', { class: 't', html: `${icon(ic)}${t}` }), h('div', { class: 'v num' }, v), h('div', { class: 'd', html: d }));
}

// ---------- 2) รายโรคแจกแจงรายวัน/สัปดาห์ ----------
function drawDzTable(s, dv, ov) {
  const m = D.meta;
  const useDay = mode === 'd' && dv;
  let cols, get, colTitle;
  if (useDay) {
    cols = []; for (let d = Math.max(1, dv.n - 13); d <= dv.n; d++) cols.push(d);
    get = (k, d) => dv.dz[k]?.[d] || 0;
    colTitle = (d) => dLabel(d);
  } else {
    const W = m.week_max;
    cols = []; for (let w = Math.max(1, W - 11); w <= W; w++) cols.push(w);
    get = (k, w) => ov?.[k]?.[0]?.[w] || 0;
    colTitle = (w) => `สัปดาห์ ${w}`;
  }
  const rows = m.diseases.map((d) => ({ d, v: cols.map((c) => get(d.k, c)) })).map((r) => ({ ...r, t: r.v.reduce((a, b) => a + b, 0) }))
    .filter((r) => r.t > 0).sort((a, b) => b.t - a.t);
  const incFrom = useDay ? (m.current === false ? Infinity : dv.n - 13) : completeWeek() + 1;
  lastDz = { cols: cols.map(colTitle), rows };
  if (!rows.length) { el.dzTbl.replaceChildren(h('div', { class: 'empty', html: `${icon('info')}<div>ไม่มีข้อมูลรายโรคของพื้นที่นี้<br><small>${useDay ? 'ข้อมูลรายวัน' : 'ไฟล์สรุปรายสัปดาห์'} ยังไม่ถูกสร้าง หรือไม่มีผู้ป่วยในช่วงนี้</small></div>` })); return; }
  el.dzTbl.replaceChildren(h('table', { class: 'tbl heat' },
    h('thead', null, h('tr', null, h('th', { class: 'l stick', style: { minWidth: '190px' } }, 'โรค'), h('th', { class: 'stick2', style: { left: '190px' } }, 'รวม'),
      cols.map((c) => h('th', { class: 'c', title: useDay ? '' : weekLabel(m.year, c) }, useDay ? dLabel(c).replace(' ', '\n') : String(c))))),
    h('tbody', null, rows.map((r) => {
      const sc = scaleFor(r.v, null);
      return h('tr', { class: s.dz.includes(r.d.k) ? 'sel' : '' },
        h('td', { class: 'l stick', style: { minWidth: '190px', maxWidth: '190px', overflow: 'hidden', textOverflow: 'ellipsis' } },
          h('button', { class: 'link', onclick: () => st.set({ dz: [r.d.k] }) }, r.d.th)),
        h('td', { class: 'stick2', style: { left: '190px', fontWeight: 600 } }, fmt(r.t)),
        r.v.map((v, i) => {
          const k = classOf(v, sc.br);
          return h('td', { class: 'c' + (cols[i] >= incFrom ? ' inc' : ''), style: k >= 0 ? { background: sc.colors[k], color: sc.inks[k] } : { color: 'var(--text-3)' } }, v ? fmt(v) : '');
        }));
    }))));
  setNote(el.dzNote, [useDay ? `14 วันล่าสุดตามวันเริ่มป่วย${m.current === false ? '' : ' ทุกช่องยังรายงานไม่ครบ'}` : `12 สัปดาห์ล่าสุด${m.lag_weeks ? ` · ลายเฉียง = ${m.lag_weeks} สัปดาห์ที่รายงานยังไม่ครบ` : ''}`, 'สีเทียบภายในโรคเดียวกัน (แต่ละแถว)']);
}

// ---------- 3) เปรียบเทียบรายสัปดาห์ · รายพื้นที่ ----------
function drawCompare(s, sets) {
  const m = D.meta, A = m.areas;
  const E = completeWeek();
  const w = cmpWeek >= 1 && cmpWeek <= m.week_max ? cmpWeek : E;
  const sel = h('select', { onchange: (e) => { cmpWeek = +e.target.value; update(st.get()); } },
    Array.from({ length: m.week_max }, (_, i) => m.week_max - i).map((x) => h('option', { value: x, selected: x === w }, `สัปดาห์ที่ ${x} (${weekLabel(m.year, x)})${x > E ? ' · ยังไม่ครบ' : ''}`)));
  el.cmpCtl.replaceChildren(h('span', { class: 'fb-label', html: `${icon('calendar')}สัปดาห์` }), sel);
  const cf = compile({ ...s, amp: '', zone: s.prov ? '' : s.zone, prov: s.prov, w: [1, 53] });
  const r = aggregate(sets, cf, { areaWeek: true });
  const level = s.prov ? 'amp' : 'prov';
  let us = units(level, cf);
  if (level === 'amp') us = us.filter((u) => u.prov === s.prov && !A.amp[u.idx[0]].x);
  const rows = us.map((u) => {
    const c = sumIdx(r.aw, u.idx.map((i) => i * 54 + w)), p = sumIdx(r.aw, u.idx.map((i) => i * 54 + w - 1));
    let c4 = 0; for (let x = Math.max(1, w - 3); x <= w; x++) c4 += sumIdx(r.aw, u.idx.map((i) => i * 54 + x));
    const md = r.histAW ? median([0, 1, 2, 3, 4].slice(0, D.nh).map((y) => sumIdx(r.histAW[y], u.idx.map((i) => i * 54 + w)))) : null;
    const ratio = md > 0 ? c / md : c > 0 ? Infinity : null;
    const status = md == null ? null : ratio >= 1.2 && c >= 2 ? 'hi' : ratio <= 0.8 ? 'lo' : 'eq';
    return { name: u.name, code: u.code, c, p, c4, md, ratio, status, rr: rate(c, sumIdx(cf.pop, u.idx)) };
  }).sort((a, b) => b.c - a.c);
  lastCmp = { w, rows };
  const tot = rows.reduce((a, x) => ({ c: a.c + x.c, p: a.p + x.p, c4: a.c4 + x.c4 }), { c: 0, p: 0, c4: 0 });
  el.cmpTbl.replaceChildren(h('table', { class: 'tbl' },
    h('thead', null, h('tr', null, ['พื้นที่', `สัปดาห์ที่ ${w}`, `สัปดาห์ที่ ${w - 1}`, 'เปลี่ยนแปลง', 'อัตราต่อแสน<br>(สัปดาห์นี้)', '4 สัปดาห์', `ค่ามัธยฐาน<br>${D.nh} ปี`, 'เท่า', 'สถานะ']
      .map((t, i) => h('th', { class: i ? '' : 'l', html: t })))),
    h('tbody', null, rows.map((x) => h('tr', null,
      h('td', { class: 'l' }, level === 'prov' ? h('button', { class: 'link', onclick: () => st.set({ prov: x.code, zone: String(A.prov[D.provByCode.get(x.code)].z) }) }, x.name) : x.name),
      h('td', { style: { fontWeight: 600 } }, fmt(x.c)), h('td', null, fmt(x.p)), h('td', { html: deltaHTML(x.c, x.p) }),
      h('td', null, fmtRate(x.rr)), h('td', null, fmt(x.c4)), h('td', null, x.md == null ? '–' : fmt(x.md)),
      h('td', null, x.ratio == null ? '–' : ratioText(x.ratio)), h('td', { html: x.status ? statusBadge(x, true) : '–' }))),
      h('tr', { class: 'grand' }, h('td', { class: 'l' }, 'รวม'), h('td', null, fmt(tot.c)), h('td', null, fmt(tot.p)), h('td', { html: deltaHTML(tot.c, tot.p) }),
        h('td', null, ''), h('td', null, fmt(tot.c4)), h('td', null, ''), h('td', null, ''), h('td', null, '')))));
  const hi = rows.filter((x) => x.status === 'hi').length;
  setNote(el.cmpNote, [`${dzTitle(s.dz)} · ${level === 'amp' ? 'รายอำเภอ' : 'รายจังหวัด'}`, `สูงกว่าค่ามัธยฐาน ${fmt(hi)} พื้นที่`, w > E ? 'สัปดาห์นี้รายงานยังไม่ครบ' : '',
    r.histAW ? '' : 'ไม่มีค่ามัธยฐานเมื่อกรองอายุ/สัญชาติ/แผนการรักษา']);
}

// ---------- 4) ผู้ป่วยรายจังหวัด แยกรายโรค (กดขยายดูรายอำเภอ) ----------
function drawProvDz(s, prov) {
  const m = D.meta, A = m.areas;
  el.pdCtl.replaceChildren(seg([['range', `สะสมสัปดาห์ ${s.w[0]}–${s.w[1]}`], ['week', 'สัปดาห์ล่าสุดที่ครบ']], pdMode, (v) => { pdMode = v; drawProvDz(st.get(), prov); }, 'ช่วงของตาราง'));
  if (!prov) { el.pdTbl.replaceChildren(h('div', { class: 'empty' }, 'ยังไม่มีข้อมูล')); return; }
  const E = completeWeek();
  const dz = (s.dz.length > 1 ? m.diseases.filter((d) => s.dz.includes(d.k)) : m.diseases).filter((d) => Object.values(prov).some((p) => p[d.k]));
  const provs = A.prov.filter((p) => !p.x && (s.zone === '' || p.z === +s.zone) && (!s.prov || p.c === s.prov));
  if (s.prov) pdOpen.add(s.prov);                         // เลือกจังหวัดแล้ว แสดงรายอำเภอให้เลย
  const val = (x) => {
    if (!x) return 0;
    if (pdMode === 'week') return x[0][E] || 0;
    let t = 0; for (let w = s.w[0]; w <= Math.min(s.w[1], m.week_max); w++) t += x[0][w] || 0;
    return t;
  };
  const active = (x) => x && x[0][E] >= 2 && x[0][E] > x[1][E];
  const rows = provs.map((p) => ({ p, v: dz.map((d) => val(prov[p.c]?.[d.k])), a: dz.map((d) => active(prov[p.c]?.[d.k])) }))
    .sort((a, b) => a.p.n.localeCompare(b.p.n, 'th'));
  const scs = dz.map((_, j) => scaleFor(rows.map((r) => r.v[j]), null));
  lastPd = { dz, rows, amps: [] };
  const cell = (v, k, act, sc) => h('td', { class: 'c' + (act ? ' over' : ''), style: k >= 0 ? { background: sc.colors[k], color: sc.inks[k] } : { color: 'var(--text-3)' } }, v ? fmt(v) : '');
  const body = [];
  for (const r of rows) {
    const open = pdOpen.has(r.p.c);
    body.push(h('tr', { class: s.prov === r.p.c ? 'sel' : '' },
      h('td', { class: 'l stick' },
        h('button', { class: 'tog' + (open ? ' open' : ''), 'aria-expanded': open, title: open ? 'ซ่อนรายอำเภอ' : 'แสดงรายอำเภอ',
          html: icon('chev-r'), onclick: () => { open ? pdOpen.delete(r.p.c) : pdOpen.add(r.p.c); drawProvDz(st.get(), prov); } }),
        h('button', { class: 'link', style: { marginLeft: '4px' }, onclick: () => st.set({ prov: r.p.c, zone: String(r.p.z) }) }, r.p.n)),
      r.v.map((v, j) => cell(v, classOf(v, scs[j].br), r.a[j], scs[j]))));
    if (!open) continue;
    const amps = ampData.get(`${s.dt}/${r.p.c}`);
    if (amps === undefined) {
      body.push(h('tr', { class: 'child' }, h('td', { class: 'l stick', colspan: 1 }, h('span', { class: 'spinner', style: { width: '14px', height: '14px', display: 'inline-block', verticalAlign: '-2px' } }), ' กำลังโหลด…'), dz.map(() => h('td'))));
      loadOvAmp(s.dt, r.p.c).then((x) => { ampData.set(`${s.dt}/${r.p.c}`, x); drawProvDz(st.get(), prov); });
      continue;
    }
    if (!amps) { body.push(h('tr', { class: 'child' }, h('td', { class: 'l stick' }, 'ไม่มีข้อมูลรายอำเภอ'), dz.map(() => h('td')))); continue; }
    const arows = Object.keys(amps).map((ac) => {
      const ai = D.ampByCode.get(ac);
      const name = ai != null ? A.amp[ai].n : 'ไม่ระบุอำเภอ';
      return { ac, name, x: ai == null || A.amp[ai].x, v: dz.map((d) => val(amps[ac][d.k])), a: dz.map((d) => active(amps[ac][d.k])) };
    }).filter((ar) => ar.v.some((v) => v)).sort((a, b) => (a.x - b.x) || a.name.localeCompare(b.name, 'th'));
    const ascs = dz.map((_, j) => scaleFor(arows.map((ar) => ar.v[j]), null));
    for (const ar of arows) {
      lastPd.amps.push({ prov: r.p.n, ...ar });
      body.push(h('tr', { class: 'child' }, h('td', { class: 'l stick', style: { paddingLeft: '42px', color: 'var(--text-2)' } }, 'อ.' + ar.name),
        ar.v.map((v, j) => cell(v, classOf(v, ascs[j].br), ar.a[j], ascs[j]))));
    }
  }
  el.pdTbl.replaceChildren(h('table', { class: 'tbl heat' },
    h('thead', null, h('tr', null, h('th', { class: 'l stick', style: { minWidth: '190px' } }, 'จังหวัด / อำเภอ'),
      dz.map((d) => h('th', { class: 'c', title: d.en, style: { whiteSpace: 'normal', minWidth: '78px', maxWidth: '96px', lineHeight: 1.25 } }, d.th)))),
    h('tbody', null, body)));
  const nAct = rows.reduce((t, r) => t + r.a.filter(Boolean).length, 0);
  setNote(el.pdNote, [pdMode === 'week' ? `สัปดาห์ที่ ${E} (${weekLabel(m.year, E)})` : `สะสมสัปดาห์ ${s.w[0]}–${s.w[1]}`, `จุดดำ ${fmt(nAct)} ช่อง (ระดับจังหวัด) = สัปดาห์ที่ ${E} สูงกว่าค่ามัธยฐาน`,
    'กดลูกศรหน้าชื่อจังหวัดเพื่อดูรายอำเภอ (สีของอำเภอเทียบกันภายในจังหวัด)', s.zone !== '' ? A.zones[+s.zone] : 'ทุกจังหวัด']);
}
const ampData = new Map();

// ---------- CSV ----------
function curveCSV() { return [lastCurve.head, lastCurve.rows]; }
function dzCSV() { return [['โรค', 'รวม', ...lastDz.cols], lastDz.rows.map((r) => [r.d.th, r.t, ...r.v])]; }
function cmpCSV() {
  const w = lastCmp.w;
  return [['พื้นที่', `สัปดาห์ ${w}`, `สัปดาห์ ${w - 1}`, 'อัตราต่อแสน', '4 สัปดาห์', 'ค่ามัธยฐาน', 'เท่า', 'สถานะ'],
    lastCmp.rows.map((x) => [x.name, x.c, x.p, x.rr?.toFixed(3) ?? '', x.c4, x.md ?? '', x.ratio != null && isFinite(x.ratio) ? x.ratio.toFixed(2) : '', { hi: 'สูงกว่า', lo: 'ต่ำกว่า', eq: 'ใกล้เคียง' }[x.status] || ''])];
}
function pdCSV() {
  return [['ระดับ', 'จังหวัด', 'อำเภอ', ...lastPd.dz.map((d) => d.th)],
    [...lastPd.rows.map((r) => ['จังหวัด', r.p.n, '', ...r.v]), ...lastPd.amps.map((a) => ['อำเภอ', a.prov, a.name, ...a.v])]];
}
