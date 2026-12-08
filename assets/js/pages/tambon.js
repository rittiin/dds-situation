// ส่วน "รายงานระดับตำบล/หมู่บ้าน" (อยู่ท้ายหน้ารายงานสถานการณ์โรค)
// ข้อมูลรายผู้ป่วยปีที่เลือก ไม่มีประชากรระดับตำบล จึงแสดงเป็นจำนวน · ใช้จังหวัด/อำเภอ/ช่วงสัปดาห์/ตัวกรองจากแถบตัวกรองด้านบน
import { h, icon, fmt, fmt2, pct, ttRow, scaleFor, classOf, compact, redRamp } from '../util.js';
import { D, loadTbIndex, loadTambon, dzName } from '../data.js';
import * as st from '../state.js';
import { drawMap } from '../map.js';
import { linesChart } from '../charts.js';
import { card, kpi, pngBtn, csvBtn, busy, errorBox, dzTitle, dzThai, chartNote, setNote } from './common.js';
import { scaleButton } from '../ui.js';

let el = {};
let token = 0;
let idx = null;
let last = null;

const setTb = (patch) => st.set({ tb: { ...st.get().tb, ...patch } });

export function mountPanel(root) {
  el = { root };
  el.kpis = h('div', { class: 'kpis' });
  el.tbl = h('div', { class: 'tbl-wrap', style: { maxHeight: '560px' } });
  el.tblHint = h('span', { class: 'hint', style: { width: 'auto', margin: 0, padding: 0 } });
  el.map = h('div', { class: 'map-wrap' });
  el.mapScale = h('span', { style: { display: 'contents' } });
  el.line = h('canvas', { 'aria-label': 'กราฟรายสัปดาห์ หมู่บ้านเทียบตำบล' });
  el.lineCtl = h('div');
  el.lineLegend = h('div', { class: 'legend' });
  el.note = chartNote();
  el.body = h('div', null,
    el.kpis,
    h('div', { class: 'grid' },
      card({
        title: 'ผู้ป่วยรายตำบล และรายหมู่บ้าน', ic: 'grid', cls: 's8 m-s12',
        info: `<ul><li>ใช้หาหมู่บ้านที่มีผู้ป่วยกระจุก เพื่อวางแผนสอบสวนโรค ควบคุมพาหะ หรือลงพื้นที่</li>
          <li>สีเข้ม = ผู้ป่วยมากเมื่อเทียบช่องอื่นในตาราง · คลิกชื่อตำบลเพื่อกรอง · คลิกตัวเลขหมู่บ้านเพื่อดูกราฟรายสัปดาห์ของหมู่นั้น</li>
          <li>แสดง <b>จำนวนราย</b> เท่านั้น เพราะไม่มีประชากรระดับตำบล/หมู่บ้าน ตำบลใหญ่จึงมีผู้ป่วยมากกว่าโดยธรรมชาติ</li></ul>`,
        acts: [el.tblHint, csvBtn('ผู้ป่วยรายตำบล-หมู่', () => csv())],
        body: [el.tbl, el.note],
      }),
      card({ title: 'แผนที่ระดับตำบล', ic: 'maps', cls: 's4 m-s12', acts: [el.mapScale, pngBtn(() => el.map.querySelector('svg'), () => ['แผนที่ระดับตำบล ' + dzTitle(last?.keys || []), last?.scope || ''])], body: [el.map] })),
    h('div', { class: 'grid' },
      card({
        title: 'ผู้ป่วยรายสัปดาห์: หมู่บ้านเทียบรวมตำบล', ic: 'lines', cls: 's12',
        acts: [el.lineCtl, pngBtn(() => el.line, () => ['ผู้ป่วยรายสัปดาห์ ' + dzTitle(last?.keys || []), last?.scope || ''])],
        body: [el.lineLegend, h('div', { class: 'chart-box short' }, el.line)],
      })));
  el.msg = h('div', { class: 'card' });
  root.replaceChildren(el.msg);
}

const message = (html) => { el.root.replaceChildren(el.msg); el.msg.replaceChildren(h('div', { class: 'empty', html })); };

export async function updatePanel(s) {
  const my = ++token;
  idx = idx || (await loadTbIndex());
  if (!idx || !Object.keys(idx.files).length) {
    message(`${icon('home')}<div><b>${D.meta.current === false ? `ปี ${D.meta.year} ไม่มีข้อมูลระดับตำบล` : 'ยังไม่มีข้อมูลระดับตำบล'}</b>${D.meta.current === false ? '<br><small>รายตำบล/หมู่บ้านมีเฉพาะปีล่าสุด</small>' : ''}</div>`);
    return;
  }
  if (!s.prov) {
    message(`${icon('pin')}<div><b>เลือกจังหวัดเพื่อดูรายตำบลและหมู่บ้าน</b><br><small>เลือกที่ช่อง "จังหวัด" ด้านบน คลิกจังหวัดบนแผนที่ หรือคลิกชื่อจังหวัดในตาราง</small></div>`);
    return;
  }
  const avail = new Set(Object.keys(idx.files));
  const keys = s.dz.filter((k) => avail.has(k));
  if (!keys.length) {
    message(`${icon('info')}<div>ยังไม่มีข้อมูลรายตำบลของ ${s.dz.map((k) => dzName(k)).join(', ')}</div>`);
    return;
  }
  const prov = s.prov, t = s.tb, amp = s.amp;
  const A = D.meta.areas;
  const provName = A.prov[D.provByCode.get(prov)]?.n || prov;
  busy(el.root, true);
  let files;
  try { files = await loadTambon(keys, prov); } catch (e) { busy(el.root, false); el.root.replaceChildren(errorBox(e)); return; }
  if (my !== token) return;
  busy(el.root, false);
  if (el.root.firstChild !== el.body) el.root.replaceChildren(el.body);

  const mk = (sel) => (sel && sel.length ? new Set(sel) : null);
  const gS = mk(s.age), nS = mk(s.nat), pS = mk(s.pt), sS = mk(t.sex);
  const [w1, w2] = s.w;
  const tmb = t.tmb && (!amp || t.tmb.startsWith(amp)) ? t.tmb : '';
  const byT = new Map();
  const weeklyArea = new Float64Array(54), weeklyMoo = new Float64Array(54);
  const names = new Map();
  let total = 0, deaths = 0, maxMoo = 0;
  for (const f of files) {
    f.tl.forEach((c, i) => names.set(c, /^\d+$/.test(f.tn[i] || '') || !f.tn[i] ? 'ไม่ระบุตำบล' : f.tn[i]));
    const L = f.w.length;
    for (let i = 0; i < L; i++) {
      const tc = f.tl[f.t[i]];
      if (amp && !tc.startsWith(amp)) continue;
      if (gS && !gS.has(f.a[i])) continue;
      if (nS && !nS.has(f.n[i])) continue;
      if (pS && !pS.has(f.p[i])) continue;
      if (sS && !sS.has(f.g[i])) continue;
      const w = f.w[i], c = f.c[i], d = f.d[i], moo = f.m[i];
      const inT = !tmb || tc === tmb;
      if (inT) {
        weeklyArea[w] += c;
        if (tmb && t.moo && moo === t.moo) weeklyMoo[w] += c;
      }
      if (w < w1 || w > w2) continue;
      let x = byT.get(tc);
      if (!x) byT.set(tc, (x = { c: 0, d: 0, moo: new Map() }));
      x.c += c; x.d += d;
      x.moo.set(moo, (x.moo.get(moo) || 0) + c);
      if (moo > maxMoo) maxMoo = moo;
      if (inT) { total += c; deaths += d; }
    }
  }
  const scope = `จ.${provName}${amp ? ' อ.' + A.amp[D.ampByCode.get(amp)]?.n : ''}${tmb ? ' ต.' + (names.get(tmb) || tmb) : ''} · สัปดาห์ ${w1}–${w2} ปี ${D.meta.year} · ตามวันเริ่มป่วย`;
  last = { keys, prov, byT, names, maxMoo, scope };

  const tWith = [...byT.entries()].filter(([c, x]) => x.c > 0 && (!tmb || c === tmb));
  const mooWith = tWith.reduce((n, [, x]) => n + [...x.moo.entries()].filter(([mm, v]) => mm > 0 && v > 0).length, 0);
  let topT = null;
  for (const [c, x] of byT) if (!topT || x.c > topT[1].c) topT = [c, x];
  el.kpis.replaceChildren(
    kpi({ cls: 'k-hero', ic: 'users', title: `ผู้ป่วย ${scope.split(' · ')[0]}`, value: fmt(total), unit: 'ราย', sub: dzThai(keys) }),
    kpi({ cls: 'k-death-hero', ic: 'pulse', title: 'ผู้เสียชีวิต', value: fmt(deaths), unit: 'ราย', sub: total ? `อัตราป่วยตาย <b>${fmt2(pct(deaths, total))}%</b>` : '' }),
    kpi({ ic: 'home', title: 'ตำบลที่มีผู้ป่วย', value: fmt(tWith.length), unit: 'ตำบล', sub: topT ? `มากสุด <b>ต.${names.get(topT[0])}</b> ${fmt(topT[1].c)} ราย` : '' }),
    kpi({ ic: 'pin', title: 'หมู่บ้านที่มีผู้ป่วย', value: fmt(mooWith), unit: 'หมู่', sub: 'ไม่รวมรายที่ไม่ระบุหมู่' }));
  el.tblHint.textContent = scope;
  drawTable(A, tmb);
  drawTbMap(prov, amp, tmb);
  drawLine(tmb, t, weeklyArea, weeklyMoo, amp);
  const all = [...byT.values()].reduce((a, x) => a + x.c, 0);
  const missingMoo = [...byT.values()].reduce((a, x) => a + (x.moo.get(0) || 0), 0);
  setNote(el.note, [missingMoo ? `ไม่ระบุหมู่ ${fmt(missingMoo)} ราย (${fmt2(pct(missingMoo, all) ?? 0)}%)` : '',
    keys.length < s.dz.length ? `ไม่มีข้อมูลรายตำบลของ ${s.dz.filter((k) => !keys.includes(k)).map((k) => dzName(k)).join(', ')}` : '']);
}

function drawTable(A, tmb) {
  const { byT, names, maxMoo } = last;
  const moos = Array.from({ length: maxMoo + 1 }, (_, i) => i);
  const groups = new Map();
  for (const [c, x] of byT) {
    const a = c.slice(0, 4);
    if (!groups.has(a)) groups.set(a, []);
    groups.get(a).push({ c, n: names.get(c) || c, ...x });
  }
  const cells = [];
  for (const [, x] of byT) for (const mm of moos) cells.push(x.moo.get(mm) || 0);
  const sc = scaleFor(cells, null, redRamp);           // ตารางสีแดงแบบหน้าการกระจาย (แผนที่เป็นเขียว)
  const rows = [];
  const ampName = (a) => A.amp[D.ampByCode.get(a)]?.n || 'ไม่ระบุอำเภอ';
  [...groups.keys()].sort((a, b) => ampName(a).localeCompare(ampName(b), 'th')).forEach((a) => {
    const list = groups.get(a).sort((x, y) => x.n.localeCompare(y.n, 'th'));
    const sum = list.reduce((acc, x) => acc + x.c, 0), sumD = list.reduce((acc, x) => acc + x.d, 0);
    rows.push(h('tr', { class: 'zone' },
      h('td', { class: 'l stick' }, h('button', { class: 'link', onclick: () => st.set({ amp: st.get().amp === a ? '' : a, tb: { ...st.get().tb, tmb: '', moo: 0 } }) }, 'อ.' + ampName(a))),
      h('td', { class: 'stick2', style: { left: '170px' } }, fmt(sum)), h('td', null, fmt(sumD)), moos.map(() => h('td', { class: 'c' }))));
    list.forEach((x) => rows.push(h('tr', { class: 'child' + (tmb === x.c ? ' sel' : '') },
      h('td', { class: 'l stick', style: { paddingLeft: '22px' } }, h('button', { class: 'link', onclick: () => setTb({ tmb: tmb === x.c ? '' : x.c, moo: 0 }) }, x.n)),
      h('td', { class: 'stick2', style: { left: '170px', fontWeight: 600 } }, fmt(x.c)), h('td', null, fmt(x.d)),
      moos.map((mm) => {
        const v = x.moo.get(mm) || 0, k = classOf(v, sc.br);
        return h('td', { class: 'c', style: k >= 0 ? { background: sc.colors[Math.min(k, sc.colors.length - 1)], color: sc.inks[Math.min(k, sc.inks.length - 1)], cursor: mm ? 'pointer' : 'default' } : { color: 'var(--text-3)' },
          title: `${x.n} หมู่ ${mm || 'ไม่ระบุ'}: ${fmt(v)} ราย`,
          onclick: mm && v ? () => setTb({ tmb: x.c, moo: mm }) : null }, v ? fmt(v) : '');
      }))));
  });
  if (!rows.length) { el.tbl.replaceChildren(h('div', { class: 'empty' }, 'ไม่มีผู้ป่วยตามตัวกรองนี้')); return; }
  el.tbl.replaceChildren(h('table', { class: 'tbl heat tbh' },
    h('thead', null, h('tr', null,
      h('th', { class: 'l stick', style: { minWidth: '170px' } }, 'อำเภอ / ตำบล'),
      h('th', { class: 'stick2', style: { left: '170px' } }, 'รวมผู้ป่วย'), h('th', null, 'เสียชีวิต'),
      moos.map((mm) => h('th', { class: 'c' }, mm ? `หมู่ ${mm}` : 'ไม่ระบุ')))),
    h('tbody', null, rows)));
}

function drawTbMap(prov, amp, tmb) {
  const { byT, names } = last;
  const vals = new Map();
  for (const [c, x] of byT) vals.set(c, x.c);
  const sel = new Set(tmb ? [tmb] : []);
  el.mapScale.replaceChildren(scaleButton('c', () => [...vals.values()]));
  drawMap(el.map, {
    level: 'tmb', prov, values: vals, sel, focus: amp && !tmb ? new Set([...byT.keys()].filter((c) => c.startsWith(amp))) : tmb ? sel : null,
    fmt: compact, legend: 'ผู้ป่วยรวม', custom: st.get().mapScale.c,
    tip: (c) => { const x = byT.get(c); return `<div class="tt-t">ต.${names.get(c) || c}</div>${ttRow('ผู้ป่วย', fmt(x?.c || 0))}${ttRow('เสียชีวิต', fmt(x?.d || 0))}`; },
    onClick: (c) => st.set({ amp: c.slice(0, 4), tb: { ...st.get().tb, tmb: st.get().tb.tmb === c ? '' : c, moo: 0 } }),
  });
}

function drawLine(tmb, t, area, moo, amp) {
  const { byT, names } = last;
  const W = Math.max(1, idx.week_max || D.meta.week_max);
  const labels = Array.from({ length: W }, (_, i) => i + 1);
  const areaName = tmb ? `ต.${names.get(tmb)}` : amp ? 'รวมอำเภอ' : 'รวมจังหวัด';
  const series = [{ label: `ผู้ป่วย${areaName}`, data: labels.map((w) => area[w]), color: '--series-this' }];
  if (tmb && t.moo) series.push({ label: `หมู่ ${t.moo}`, data: labels.map((w) => moo[w]), color: '--series-last' });
  const x = tmb ? byT.get(tmb) : null;
  const moos = x ? [...x.moo.entries()].filter(([mm, v]) => mm > 0 && v > 0).map(([mm]) => mm).sort((a, b) => a - b) : [];
  el.lineCtl.replaceChildren(h('label', { class: 'fb-field', style: { flexDirection: 'row', alignItems: 'center', gap: '8px' } },
    h('span', { class: 'fb-label', html: `${icon('home')}หมู่บ้าน` }),
    h('select', { class: 'fb-select', disabled: !moos.length, onchange: (e) => setTb({ moo: +e.target.value }) },
      h('option', { value: 0 }, tmb ? 'เลือกหมู่' : 'เลือกตำบลก่อน'), moos.map((mm) => h('option', { value: mm, selected: mm === t.moo }, `หมู่ ${mm}`)))));
  el.lineLegend.innerHTML = series.map((sr) => `<span style="color:var(${sr.color})"><i></i>${sr.label}</span>`).join('');
  linesChart(el.line, { labels, series, yTitle: 'จำนวนผู้ป่วย', be: D.meta.year });
}

function csv() {
  const { byT, names, maxMoo } = last;
  const moos = Array.from({ length: maxMoo + 1 }, (_, i) => i);
  const header = ['รหัสตำบล', 'ตำบล', 'อำเภอ', 'ผู้ป่วย', 'เสียชีวิต', ...moos.map((mm) => (mm ? `หมู่ ${mm}` : 'ไม่ระบุหมู่'))];
  const A = D.meta.areas;
  return [header, [...byT.entries()].map(([c, x]) => [c, names.get(c) || c, A.amp[D.ampByCode.get(c.slice(0, 4))]?.n || '', x.c, x.d, ...moos.map((mm) => x.moo.get(mm) || 0)])];
}
