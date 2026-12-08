// หน้าแรก: ภาพรวมทุกโรค (ตารางเฝ้าระวัง + แผนภาพความร้อนเทียบค่ามัธยฐาน)
// ใช้ไฟล์สรุป data/ov/<o|r>/<TH|z<เขต>|จังหวัด>.json ที่รวมยอดรายสัปดาห์ของทุกโรคไว้แล้ว
import { h, icon, fmt, fmt1, fmt2, fmtRate, rate, median, quantile, sparkline, diverging, ratioClass, divInk, weekLabel, showTip, moveTip, hideTip, ttRow, css, weekSpan } from '../util.js';
import { D, completeWeek, dzName, loadOv as loadOvShared } from '../data.js';
import { barChart } from '../charts.js';
import * as st from '../state.js';
import { areaSelects, areaLabel, filterBar as fb } from '../ui.js';
import { card, kpi, csvBtn, statusBadge, ratioText, deltaHTML, setHead, busy, errorBox, limitsBox } from './common.js';

let el = {};
let token = 0;
let sort = { key: 'alert', dir: -1 };
let grp = -1;
let rows = [];
const cache = new Map();

export const filter = { week: true, dt: true };

export function filterBar(s) {
  const area = areaSelects(s, (p) => st.set(p));
  // หน้านี้สรุประดับจังหวัดเป็นอย่างต่ำ: ซ่อนตัวเลือกอำเภอ
  area.lastChild.remove();
  fb({ ...filter, areaEl: area, onReset: () => st.reset(['zone', 'prov', 'amp', 'w', 'dt']) });
}

const loadOv = async (dt, key) => (await loadOvShared(dt, key)) || {};

export function mount(main) {
  el = {};
  el.kpis = h('div', { class: 'kpis' });
  el.groups = h('div', { class: 'pick-groups', style: { marginBottom: '12px' } });
  el.tbl = h('div', { class: 'tbl-wrap', style: { maxHeight: 'none' } });
  el.heat = h('div', { class: 'tbl-wrap', style: { maxHeight: '620px' } });
  el.heatLegend = h('div', { class: 'map-legend' });
  el.grp = h('canvas', { 'aria-label': 'สัดส่วนผู้ป่วยตามกลุ่มโรค' });
  el.grpNote = h('p', { class: 'chart-note' });
  el.cal = h('div', { class: 'tbl-wrap', style: { maxHeight: '520px' } });
  el.calNote = h('p', { class: 'chart-note' });
  main.replaceChildren(
    el.kpis,
    h('div', { class: 'grid' },
      card({
        title: 'สัดส่วนผู้ป่วยตามกลุ่มโรค', ic: 'layers', cls: 's5 m-s12',
        info: 'จำนวนผู้ป่วยรวมของแต่ละกลุ่มโรคในช่วงสัปดาห์ที่เลือก และร้อยละของผู้ป่วยทั้งหมด · โรคที่มีผู้ป่วยมาก (เช่น อุจจาระร่วง ไข้หวัดใหญ่) ทำให้กลุ่มนั้นสูง ควรดูรายโรคประกอบ',
        body: [h('div', { class: 'chart-box' }, el.grp), el.grpNote],
      }),
      card({
        title: 'ปฏิทินเฝ้าระวังโรค', ic: 'calendar', cls: 's7 m-s12',
        info: `<ul><li>แต่ละช่อง = ผู้ป่วยเดือนนั้นเทียบค่าเฉลี่ยทั้งปี (ค่ามัธยฐาน ${D.nh} ปี) · สีเข้ม = <b>ช่วงที่โรคมักสูง</b> (ฤดูกาลของโรค)</li>
          <li>กรอบเขียว = เดือนปัจจุบัน · เรียงโรคที่มักสูงใน 3 เดือนนี้ (เดือนนี้ + 2 เดือนข้างหน้า) ไว้บนสุด ใช้วางแผนเตรียมรับมือและสื่อสารความเสี่ยงล่วงหน้า</li>
          <li>ตัวเลข = จำนวนเท่าของค่าเฉลี่ยรายเดือน เช่น 1.8 = สูงกว่าเดือนทั่วไป 1.8 เท่า</li></ul>`,
        body: [el.cal, el.calNote],
      })),
    h('div', { class: 'grid' },
      card({
        title: 'ตารางเฝ้าระวังรายโรค', ic: 'virus', cls: 's12',
        info: `ใช้คัดกรองว่า<b>โรคไหนควรให้ความสนใจ</b>ในพื้นที่ที่เลือก
          <ul><li><b>เทียบค่ามัธยฐาน</b> = ผู้ป่วย 4 สัปดาห์ล่าสุดที่รายงานครบ ÷ ค่ามัธยฐาน ${D.nh} ปีของช่วงเดียวกัน · ≥ 1.2 เท่า (และ ≥ 5 ราย) = สูงกว่า · ≤ 0.8 = ต่ำกว่า</li>
          <li><b>แนวโน้ม</b> เส้นน้ำเงิน = ปีที่เลือก เส้นประ = ค่ามัธยฐาน แถบ = ควอไทล์ 1–3 (16 สัปดาห์ล่าสุด)</li>
          <li>โรคที่ยอดน้อย อัตราส่วนแกว่งมาก ควรดูจำนวนรายประกอบ · คลิกแถวเพื่อดูรายละเอียดโรค</li></ul>`,
        hint: 'เรียงโรคที่สูงกว่าค่ามัธยฐานขึ้นก่อน · คลิกชื่อโรคเพื่อดูรายละเอียด · คลิกหัวตารางเพื่อเรียงลำดับ',
        acts: [csvBtn('ภาพรวมทุกโรค', () => csv())],
        body: [el.groups, el.tbl],
      }),
      card({
        title: `แผนภาพความร้อน: ผู้ป่วยรายสัปดาห์เทียบค่ามัธยฐาน ${D.nh} ปี`, ic: 'flame', cls: 's12',
        info: `<ul><li>อ่านตามแถว: สีแดงต่อเนื่องหลายสัปดาห์ = โรคนั้นสูงกว่าปกติเป็นช่วงยาว ไม่ใช่แค่สัปดาห์เดียว</li>
          <li>อ่านตามคอลัมน์: หลายโรคแดงพร้อมกันในสัปดาห์เดียว อาจเป็นผลจากการรายงานที่เพิ่มขึ้น ไม่ใช่การระบาดพร้อมกัน</li>
          <li>ตัวเลขในช่อง = จำนวนเท่าของค่ามัธยฐาน เช่น 2.1 = สูงกว่าปกติ 2.1 เท่า</li></ul>`,
        hint: `แต่ละช่อง = ผู้ป่วยสัปดาห์นั้น ÷ ค่ามัธยฐานของสัปดาห์เดียวกันใน ${D.nh} ปีก่อน · แดง = สูงกว่า น้ำเงิน = ต่ำกว่า`,
        body: [el.heat, el.heatLegend],
      })), limitsBox(['หน้านี้สรุประดับประเทศ เขต หรือจังหวัด ไม่ใช้ตัวกรองอายุ/สัญชาติ/แผนการรักษา']));
}

function areaKey(s) {
  if (s.prov) return s.prov;
  if (s.zone !== '') return `z${s.zone}`;
  return 'TH';
}
function areaPop(s) {
  const A = D.meta.areas;
  if (s.prov) return A.prov[D.provByCode.get(s.prov)].pop;
  if (s.zone !== '') return A.prov.filter((p) => p.z === +s.zone).reduce((t, p) => t + p.pop, 0);
  return A.prov.reduce((t, p) => t + p.pop, 0);
}

export async function update(s) {
  const my = ++token;
  const m = D.meta;
  setHead({
    crumb: 'ภาพรวม', crumbIc: 'dashboard',
    title: 'ภาพรวมสถานการณ์โรค',
    sub: `${areaLabel({ ...s, amp: '' })} · สัปดาห์ ${s.w[0]}–${s.w[1]} (${weekSpan(m.year, s.w[0], s.w[1])}) · ตามวันและสถานที่${s.dt === 'o' ? 'เริ่มป่วย' : 'รายงาน'} · ${m.diseases.length} โรค`,
  });
  busy(el.tbl.parentElement, true);
  let ov;
  try { ov = await loadOv(s.dt, areaKey(s)); } catch (e) { el.tbl.replaceChildren(errorBox(e)); return; }
  if (my !== token) return;
  busy(el.tbl.parentElement, false);
  const pop = areaPop(s);
  const end = completeWeek(), start = Math.max(1, end - 3);
  const pStart = Math.max(1, start - 4), pEnd = start - 1;   // 4 สัปดาห์ก่อนหน้า
  const W = m.week_max;
  rows = m.diseases.map((d) => {
    const x = ov[d.k];
    if (!x) return { d, c: 0, dd: 0, cur: 0, med: 0, ratio: null, status: 'eq', prev: 0, trend: null, wk: null };
    const [c, dd, ...hy] = x;
    let tot = 0, deaths = 0, prev = 0, cur = 0, med = 0, before = 0;
    for (let w = s.w[0]; w <= Math.min(s.w[1], W); w++) { tot += c[w]; deaths += dd[w]; prev += hy[0][w]; }
    const medW = new Float64Array(54), q1 = new Float64Array(54), q3 = new Float64Array(54);
    for (let w = 1; w <= 53; w++) {
      const v = hy.slice(0, D.nh).map((y) => y[w]);
      medW[w] = median(v); q1[w] = quantile(v, 0.25); q3[w] = quantile(v, 0.75);
    }
    for (let w = start; w <= end; w++) { cur += c[w]; med += medW[w]; }
    for (let w = pStart; w <= pEnd; w++) before += c[w];
    const ratio = med > 0 ? cur / med : cur > 0 ? Infinity : null;
    // สูงกว่า: >= 1.2 เท่าและผู้ป่วยอย่างน้อย 5 ราย (กันโรคที่ยอดน้อยมากแกว่งเป็นสัดส่วนสูง)
    const status = ratio == null ? 'eq' : ratio >= 1.2 && cur >= 5 ? 'hi' : ratio <= 0.8 ? 'lo' : 'eq';
    return { d, c: tot, dd: deaths, cur, med, ratio, status, prev, before, rateV: rate(tot, pop), wk: c, medW, q1, q3 };
  });
  drawGroups(s, ov);
  drawCalendar(ov);
  const hi = rows.filter((r) => r.status === 'hi');
  const rising = rows.filter((r) => r.before > 0 && r.cur >= 5 && r.cur / r.before >= 1.25);
  const withDeath = rows.filter((r) => r.dd > 0);
  const top = [...hi].sort((a, b) => b.ratio - a.ratio).slice(0, 3);
  el.kpis.replaceChildren(
    kpi({ cls: hi.length ? 'k-alert' : 'k-ok', ic: 'alert', title: 'โรคที่สูงกว่าค่ามัธยฐาน', value: fmt(hi.length), unit: `จาก ${rows.filter((r) => r.wk).length} โรค`,
      sub: hi.length ? top.map((r) => `<b>${r.d.th}</b> ${isFinite(r.ratio) ? fmt2(r.ratio) + '×' : 'ใหม่'}`).join(' · ') : `สัปดาห์ ${start}–${end}` }),
    kpi({ ic: 'up', title: 'โรคที่มีแนวโน้มเพิ่มขึ้น', value: fmt(rising.length), unit: 'โรค',
      sub: `4 สัปดาห์ล่าสุดเพิ่มขึ้น ≥ 25% จาก 4 สัปดาห์ก่อนหน้า` }),
    kpi({ cls: 'k-death', ic: 'pulse', title: 'โรคที่มีผู้เสียชีวิต', value: fmt(withDeath.length), unit: 'โรค',
      sub: `รวม <b>${fmt(withDeath.reduce((t, r) => t + r.dd, 0))}</b> ราย · สัปดาห์ ${s.w[0]}–${s.w[1]}` }),
    kpi({ ic: 'calendar', title: 'ช่วงที่ใช้เทียบ', value: `${start}–${end}`, unit: 'สัปดาห์',
      sub: `${weekLabel(m.year, start).split(' – ')[0]} – ${weekLabel(m.year, end).split(' – ')[1]} ${m.lag_weeks ? ` · ไม่รวม ${m.lag_weeks} สัปดาห์ล่าสุดที่รายงานยังไม่ครบ` : ''}` }));

  // กลุ่มโรค
  const gs = [-1, ...new Set(m.diseases.map((d) => d.g))].sort((a, b) => a - b);
  el.groups.replaceChildren(...gs.map((g) => h('button', { class: g === grp ? 'on' : '', onclick: () => { grp = g; update(st.get()); } },
    g < 0 ? `ทุกกลุ่ม (${m.diseases.length})` : `${m.groups[g]} (${m.diseases.filter((d) => d.g === g).length})`)));
  drawTable(s, start, end);
  drawHeat(s);
}

const COLS = [
  ['name', 'โรค', true], ['c', 'ผู้ป่วยสะสม'], ['rateV', 'อัตราป่วย<br>ต่อแสน'], ['cur', '4 สัปดาห์<br>ล่าสุด'],
  ['alert', 'เทียบค่ามัธยฐาน<br>4 สัปดาห์ล่าสุด'], ['yoy', 'เทียบช่วงเดียวกัน<br>ปีก่อน'], ['trend', 'แนวโน้ม<br>16 สัปดาห์'], ['dd', 'ผู้เสียชีวิต'], ['cfr', 'อัตราป่วย<br>ตาย (%)'],
];
function drawTable(s, start, end) {
  const order = { hi: 2, eq: 1, lo: 0 };
  const val = (r, k) => {
    switch (k) {
      case 'name': return r.d.th;
      case 'alert': return r.wk ? order[r.status] * 1e6 + Math.min(r.ratio ?? 0, 999) : -1;
      case 'yoy': return r.prev > 0 ? (r.c - r.prev) / r.prev : -Infinity;
      case 'cfr': return r.c ? r.dd / r.c : -1;
      case 'trend': return r.before > 0 ? r.cur / r.before : -1;
      default: return r[k] ?? -1;
    }
  };
  const list = rows.filter((r) => grp < 0 || r.d.g === grp).sort((a, b) => {
    const x = val(a, sort.key), y = val(b, sort.key);
    return sort.key === 'name' ? x.localeCompare(y, 'th') * sort.dir : (x - y) * sort.dir;
  });
  const W = D.meta.week_max, from = Math.max(1, W - 15);
  const th = ([k, t, l]) => h('th', {
    class: (l ? 'l ' : '') + (sort.key === k ? 'sorted' : ''),
    onclick: () => { sort = { key: k, dir: sort.key === k ? -sort.dir : k === 'name' ? 1 : -1 }; drawTable(st.get(), start, end); },
    html: `${t} ${icon('sort')}`,
  });
  const go = (k) => { st.set({ dz: [k] }, { silent: true }); st.goto('situation'); window.dispatchEvent(new HashChangeEvent('hashchange')); };
  el.tbl.replaceChildren(h('table', { class: 'tbl' },
    h('thead', null, h('tr', null, COLS.map(th))),
    h('tbody', null, list.map((r) => {
      const spark = r.wk ? sparkline([
        { data: Array.from({ length: W - from + 1 }, (_, i) => r.medW[from + i]), color: 'var(--series-median)', dash: true, width: 1.2 },
        { data: Array.from({ length: W - from + 1 }, (_, i) => r.wk[from + i]), color: 'var(--series-this)', width: 2 },
      ], { band: { lo: Array.from({ length: W - from + 1 }, (_, i) => r.q1[from + i]), hi: Array.from({ length: W - from + 1 }, (_, i) => r.q3[from + i]) } }) : '';
      return h('tr', { class: 'click', onclick: () => go(r.d.k) },
        h('td', { class: 'l', style: { whiteSpace: 'normal', minWidth: '220px', maxWidth: '300px' } }, h('div', { class: 'dz-cell' }, h('button', { class: 'link' }, r.d.th), h('small', null, `${r.d.en} · ${D.meta.groups[r.d.g]}`))),
        h('td', null, fmt(r.c)), h('td', null, fmtRate(r.rateV)), h('td', null, fmt(r.cur)),
        h('td', { html: r.wk ? `<div style="display:flex;gap:8px;justify-content:flex-end;align-items:center"><span class="num" style="font-weight:600">${ratioText(r.ratio)}</span>${statusBadge(r, true)}</div>` : '–' }),
        h('td', { html: r.wk ? deltaHTML(r.c, r.prev) : '–' }),
        h('td', { html: spark, title: `สัปดาห์ ${from}–${W}: เส้นทึบ = ปีที่เลือก · เส้นประ = ค่ามัธยฐาน · แถบ = ควอไทล์ 1–3` }),
        h('td', null, fmt(r.dd)), h('td', null, r.c ? fmt2((r.dd / r.c) * 100) : '–'));
    }))));
}

function drawHeat(s) {
  const m = D.meta, W = m.week_max;
  const from = Math.max(1, W - 19);
  const weeks = Array.from({ length: W - from + 1 }, (_, i) => from + i);
  const incFrom = W - m.lag_weeks + 1;
  const list = rows.filter((r) => r.wk && (grp < 0 || r.d.g === grp) && r.c > 0)
    .sort((a, b) => ({ hi: 2, eq: 1, lo: 0 }[b.status] - { hi: 2, eq: 1, lo: 0 }[a.status]) || (b.ratio ?? 0) - (a.ratio ?? 0));
  const pal = diverging();
  const table = h('table', { class: 'tbl heat' },
    h('thead', null, h('tr', null, h('th', { class: 'l stick', style: { minWidth: '200px' } }, 'โรค'),
      weeks.map((w) => h('th', { class: 'c', title: weekLabel(m.year, w) }, String(w))))),
    h('tbody', null, list.map((r) => h('tr', null,
      h('td', { class: 'l stick', style: { minWidth: '200px', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis' } }, r.d.th),
      weeks.map((w) => {
        const md = r.medW[w], c = r.wk[w];
        const ratio = md > 0 ? c / md : c > 0 ? Infinity : null;
        const k = c < 2 && md < 2 ? 3 : ratioClass(ratio);
        return h('td', { class: 'c' + (w >= incFrom ? ' inc' : ''), style: { background: pal[k], color: divInk(k) }, 'data-k': r.d.k, 'data-w': w },
          ratio == null ? '' : isFinite(ratio) ? fmt2(ratio).replace(/0$/, '') : 'ใหม่');
      })))));
  table.addEventListener('pointerover', (e) => {
    const td = e.target.closest('td.c');
    if (!td) return hideTip();
    const r = rows.find((x) => x.d.k === td.dataset.k), w = +td.dataset.w;
    showTip(`<div class="tt-t">${r.d.th} · สัปดาห์ที่ ${w}</div><div style="color:var(--text-3);margin:-2px 0 4px">${weekLabel(m.year, w)}</div>${ttRow('ผู้ป่วย', fmt(r.wk[w]))}${ttRow(`ค่ามัธยฐาน ${D.nh} ปี`, fmt(r.medW[w]))}${ttRow('ควอไทล์ 1–3', `${fmt(r.q1[w])}–${fmt(r.q3[w])}`)}${w >= incFrom ? '<div style="color:var(--text-3);margin-top:4px">รายงานยังเข้าไม่ครบ</div>' : ''}`, e);
  });
  table.addEventListener('pointermove', (e) => { if (e.target.closest('td.c')) moveTip(e); });
  table.addEventListener('pointerleave', hideTip);
  el.heat.replaceChildren(table);
  const labels = ['< 0.5', '0.5–0.65', '0.65–0.8', '0.8–1.2', '1.2–1.5', '1.5–2', '≥ 2'];
  el.heatLegend.replaceChildren(
    h('span', null, 'เท่าของค่ามัธยฐาน'),
    h('div', { class: 'steps' }, labels.map((t, i) => h('span', null, h('i', { style: { background: pal[i] } }), h('em', null, t)))),
    h('span', { html: `<span style="display:inline-block;width:14px;height:10px;background:repeating-linear-gradient(135deg,transparent 0 3px,rgba(214,162,28,.5) 3px 5px);margin-right:4px;vertical-align:-1px"></span>รายงานยังไม่ครบ` }),
    h('span', { style: { color: 'var(--text-3)' } }, '· ช่องที่ผู้ป่วยและค่ามัธยฐานน้อยกว่า 2 ราย แสดงเป็นสีกลาง'));
}

function csv() {
  const header = ['รหัส', 'โรค', 'Disease', 'กลุ่มโรค', 'ผู้ป่วยสะสม', 'อัตราป่วยต่อแสน', '4 สัปดาห์ล่าสุด', 'ค่ามัธยฐาน 4 สัปดาห์', 'เท่าของค่ามัธยฐาน', 'สถานะ', 'ช่วงเดียวกันปีก่อน', 'ผู้เสียชีวิต'];
  const stt = { hi: 'สูงกว่า', lo: 'ต่ำกว่า', eq: 'ใกล้เคียง' };
  return [header, rows.map((r) => [r.d.k, r.d.th, r.d.en, D.meta.groups[r.d.g], r.c, r.rateV?.toFixed(3) ?? '', r.cur, r.med, r.ratio != null && isFinite(r.ratio) ? r.ratio.toFixed(2) : '', stt[r.status], r.prev, r.dd])];
}

function drawGroups(s, ov) {
  const m = D.meta;
  const tot = m.groups.map(() => 0);
  for (const d of m.diseases) {
    const x = ov[d.k];
    if (!x) continue;
    for (let w = s.w[0]; w <= Math.min(s.w[1], m.week_max); w++) tot[d.g] += x[0][w] || 0;
  }
  const all = tot.reduce((a, b) => a + b, 0) || 1;
  const order = tot.map((v, i) => i).filter((i) => tot[i] > 0).sort((a, b) => tot[b] - tot[a]);
  barChart(el.grp, {
    labels: order.map((i) => m.groups[i]), values: order.map((i) => tot[i]), horizontal: true,
    fmt: (v) => `${fmt(v)} (${fmt2((v / all) * 100)}%)`,
    tip: (j) => [` ${fmt(tot[order[j]])} ราย · ร้อยละ ${fmt2((tot[order[j]] / all) * 100)}`, ` ${m.diseases.filter((d) => d.g === order[j]).length} โรค`],
    onClick: (j) => { grp = order[j]; update(st.get()); },
  });
  el.grpNote.innerHTML = `${icon('alert')}<span>ผู้ป่วยรวมทุกโรค ${fmt(all)} ราย · สัปดาห์ ${s.w[0]}–${s.w[1]} · คลิกแท่งเพื่อกรองตารางด้านล่างตามกลุ่ม</span>`;
}

// ปฏิทินเฝ้าระวัง: เดือนที่โรคมักสูง (ค่ามัธยฐาน 5 ปีรายเดือน ÷ ค่าเฉลี่ยรายเดือน)
const CAL = ['#fff6e0', '#fde4a8', '#f8c862', '#eda100', '#b97c00', '#7a5200'];
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function drawCalendar(ov) {
  const m = D.meta;
  const wMonth = [0];                               // สัปดาห์ -> เดือน (ใช้วันพุธของสัปดาห์)
  const j = new Date(Date.UTC(m.year - 543, 0, 1));
  for (let w = 1; w <= 53; w++) {
    const mid = new Date(j.getTime() - j.getUTCDay() * 864e5 + ((w - 1) * 7 + 3) * 864e5);
    wMonth.push(mid.getUTCFullYear() === m.year - 543 ? mid.getUTCMonth() : w < 10 ? 0 : 11);
  }
  const nowM = new Date().getMonth(), next = [nowM, (nowM + 1) % 12, (nowM + 2) % 12];
  const list = [];
  for (const d of m.diseases) {
    const x = ov[d.k];
    if (!x || (grp >= 0 && d.g !== grp)) continue;
    const monthly = x.slice(2, 2 + D.nh).map((y) => { const a = Array(12).fill(0); for (let w = 1; w <= 53; w++) a[wMonth[w]] += y[w] || 0; return a; });
    const med = Array.from({ length: 12 }, (_, i) => median(monthly.map((a) => a[i])));
    const mean = med.reduce((a, b) => a + b, 0) / 12;
    if (mean < 2) continue;                          // ยอดน้อยมาก ฤดูกาลไม่ชัด
    const idx = med.map((v) => v / mean);
    list.push({ d, idx, peak: Math.max(...next.map((i) => idx[i])) });
  }
  list.sort((a, b) => b.peak - a.peak);
  const cls = (v) => (v < 0.8 ? 0 : v < 1 ? 1 : v < 1.2 ? 2 : v < 1.5 ? 3 : v < 2 ? 4 : 5);
  el.cal.replaceChildren(h('table', { class: 'tbl heat cal' },
    h('thead', null, h('tr', null, h('th', { class: 'l stick', style: { minWidth: '170px' } }, 'โรค'),
      MON.map((t, i) => h('th', { class: 'c' + (i === nowM ? ' now' : '') }, t)))),
    h('tbody', null, list.map((r) => h('tr', null,
      h('td', { class: 'l stick', style: { minWidth: '170px', maxWidth: '170px', overflow: 'hidden', textOverflow: 'ellipsis' } }, r.d.th),
      r.idx.map((v, i) => {
        const k = cls(v);
        return h('td', { class: 'c' + (i === nowM ? ' now' : next.includes(i) ? ' next' : ''), style: { background: CAL[k], color: k >= 4 ? '#fff' : '#3d2a00' },
          title: `${r.d.th} · ${MON[i]}: ${fmt2(v)} เท่าของค่าเฉลี่ยรายเดือน` }, v >= 1.2 ? fmt1(v) : '');
      }))))));
  const soon = list.filter((r) => r.peak >= 1.2).slice(0, 5).map((r) => r.d.th);
  el.calNote.innerHTML = `${icon('alert')}<span>${soon.length ? `ช่วง ${MON[next[0]]}–${MON[next[2]]} โรคที่มักสูงกว่าปกติ: <b>${soon.join(', ')}</b>` : 'ช่วงนี้ไม่มีโรคที่มักสูงกว่าปกติชัดเจน'} · จากค่ามัธยฐาน ${D.nh} ปี (${m.hist_years[0]}–${m.years[4]}) · แสดงตัวเลขเฉพาะเดือนที่ ≥ 1.2 เท่า</span>`;
}
