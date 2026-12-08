// หน้า 4: แผนที่และตารางการกระจายของโรค (พื้นที่ × สัปดาห์)
import { h, icon, fmt, fmt1, fmt2, fmtRate, rate, ttRow, scaleFor, classOf, median, compact, showTip, moveTip, hideTip, redRamp, softDiverging, softInk, ratioClass } from '../util.js';
import { D, loadDiseases, compile, aggregate, units, sumIdx, dzName } from '../data.js';
import * as st from '../state.js';
import { drawMap } from '../map.js';
import { seg, areaLabel, scaleButton } from '../ui.js';
import { card, pngBtn, csvBtn, scopeText, dzTitle, dzThai, busy, errorBox, setHead, limitsBox } from './common.js';

let el = {};
let token = 0;
let sortKey = 'name';
let colorMode = 'med';      // med = สีตามเท่าของค่ามัธยฐาน 5 ปี, count = สีตามจำนวน/อัตรา
let last = null;

export const filter = { dz: true, area: true, week: true, dt: true };

export function mount(main) {
  el = {};
  el.ctl = h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } });
  el.map = h('div', { class: 'map-wrap' });
  el.mapScale = h('span', { style: { display: 'contents' } });
  el.tbl = h('div', { class: 'tbl-wrap', style: { maxHeight: '640px' } });
  el.legend = h('div', { class: 'map-legend' });
  main.replaceChildren(
    h('div', { class: 'grid' },
      card({
        title: 'แผนที่', ic: 'maps', cls: 's4 m-s12',
        acts: [el.mapScale, pngBtn(() => el.map.querySelector('svg'), () => [`แผนที่การกระจาย ${dzTitle(st.get().dz)}`, scopeText(st.get())])],
        body: [el.map],
      }),
      card({
        title: 'ตารางการกระจายรายสัปดาห์', ic: 'grid', cls: 's8 m-s12',
        info: `แต่ละแถวคือพื้นที่ แต่ละคอลัมน์คือสัปดาห์ระบาดวิทยา ตัวเลขในช่อง = ผู้ป่วยหรืออัตราต่อแสน
          <ul><li><b>สีเทียบค่ามัธยฐาน ${D.nh} ปี</b> (ค่าเริ่มต้น): เทียบกับสัปดาห์เดียวกันของ ${D.nh} ปีก่อนในพื้นที่นั้น · <b>แดง/ชมพู</b> = สูงกว่าปกติ · <b>ขาว</b> = ใกล้เคียง (0.8–1.2 เท่า) · <b>ฟ้า/น้ำเงิน</b> = ต่ำกว่าปกติ</li>
          <li>แดงต่อเนื่องหลายสัปดาห์ = สัญญาณที่ควรตรวจสอบ · ดูการ<b>ลามข้ามพื้นที่</b> เมื่อสีแดงเริ่มที่จังหวัดหนึ่งแล้วไปจังหวัดข้างเคียง</li>
          <li><b>สีตามจำนวน</b>: ใช้ดูว่าพื้นที่/สัปดาห์ไหนมีผู้ป่วยมาก (ไม่เทียบกับปกติ) · ช่องลายเฉียง = รายงานยังไม่ครบ ไม่นำมาเทียบ</li></ul>`,
        acts: [csvBtn('การกระจายรายสัปดาห์', () => csv())],
        body: [el.ctl, h('div', { style: { height: '10px' } }), el.tbl, el.legend],
      })), limitsBox());
}

export async function update(s) {
  const my = ++token;
  const m = D.meta, A = m.areas;
  setHead({ crumb: 'การกระจายรายสัปดาห์', crumbIc: 'grid', title: `การกระจายรายสัปดาห์ <span class="dzname">${dzThai(s.dz)}</span>`, sub: `${dzTitle(s.dz)} · ${scopeText(s)}`, dz: s.dz });
  // ระดับอำเภอต้องเลือกเขตหรือจังหวัดก่อน (ทั้งประเทศ 900+ แถว ใช้งานบนแท็บเล็ตไม่สะดวก)
  let level = s.spreadLevel;
  if (level === 'amp' && !s.prov && s.zone === '') level = 'prov';
  // เลือกจังหวัดแล้ว ระดับจังหวัดเหลือแถวเดียว: แสดงรายอำเภอแทน
  if (s.prov && level !== 'amp') level = 'amp';
  el.ctl.replaceChildren(
    h('span', { class: 'fb-label', html: `${icon('layers')}ระดับ` }),
    seg([['zone', 'เขตสุขภาพ'], ['prov', 'จังหวัด'], ['amp', 'อำเภอ']], level, (v) => st.set({ spreadLevel: v }), 'ระดับพื้นที่'),
    h('span', { class: 'fb-label', style: { marginLeft: '8px' }, html: `${icon('activity')}ค่า` }),
    seg([['r', 'อัตราต่อแสน'], ['c', 'ผู้ป่วย']], s.measure === 'c' ? 'c' : 'r', (v) => st.set({ measure: v }), 'ค่าในตาราง'),
    h('span', { class: 'fb-label', style: { marginLeft: '8px' }, html: `${icon('sort')}เรียง` }),
    seg([['name', 'ชื่อ'], ['total', 'ผู้ป่วยรวม'], ['recent', '4 สัปดาห์ล่าสุด']], sortKey, (v) => { sortKey = v; update(st.get()); }, 'เรียงลำดับ'),
    h('span', { class: 'fb-label', style: { marginLeft: '8px' }, html: `${icon('grid')}สีของช่อง` }),
    seg([['med', `เทียบค่ามัธยฐาน ${D.nh} ปี`], ['count', 'ตามจำนวน']], colorMode, (v) => { colorMode = v; update(st.get()); }, 'สีของช่อง'),
    s.spreadLevel === 'amp' && level !== 'amp' ? h('span', { class: 'hint', style: { color: 'var(--text-3)', fontSize: '12.5px' } }, 'เลือกเขตหรือจังหวัดก่อน เพื่อดูระดับอำเภอ') : '');

  busy(el.tbl.parentElement, true);
  let sets;
  try { sets = await loadDiseases(s.dt, s.dz); } catch (e) { busy(el.tbl.parentElement, false); el.tbl.replaceChildren(errorBox(e)); return; }
  if (my !== token) return;
  busy(el.tbl.parentElement, false);
  const cf = compile(s);
  const r = aggregate(sets, cf, { areaWeek: true });
  const W = Math.max(1, m.week_max);
  const incFrom = W - m.lag_weeks + 1;
  const isRate = s.measure !== 'c';
  let rows = units(level, cf);
  if (level === 'amp') rows = rows.filter((u) => !A.amp[u.idx[0]].x || sumIdx(r.byArea, u.idx));
  rows = rows.map((u) => {
    const pop = sumIdx(cf.pop, u.idx);
    const wk = new Float64Array(W + 1), over = new Uint8Array(W + 1), med = new Float64Array(W + 1).fill(NaN);
    for (let w = 1; w <= W; w++) {
      let c = 0;
      for (const i of u.idx) c += r.aw[i * 54 + w];
      wk[w] = c;
      if (r.histAW && w < incFrom) {
        const ys = [0, 1, 2, 3, 4].slice(0, D.nh).map((y) => { let t = 0; for (const i of u.idx) t += r.histAW[y][i * 54 + w]; return t; });
        const md = median(ys);
        med[w] = md;
        over[w] = c >= 2 && c > md ? 1 : 0;
      }
    }
    let tot = 0, recent = 0;
    for (let w = s.w[0]; w <= Math.min(s.w[1], W); w++) tot += wk[w];
    for (let w = Math.max(1, incFrom - 4); w < incFrom; w++) recent += wk[w];
    return { ...u, pop, wk, over, med, tot, recent };
  });
  if (sortKey === 'name' && level !== 'zone') rows.sort((a, b) => a.name.localeCompare(b.name, 'th'));
  if (sortKey === 'total') rows.sort((a, b) => b.tot - a.tot);
  else if (sortKey === 'recent') rows.sort((a, b) => b.recent - a.recent);
  const val = (u, w) => (isRate ? rate(u.wk[w], u.pop) ?? 0 : u.wk[w]);
  const cells = [];
  rows.forEach((u) => { for (let w = s.w[0]; w <= Math.min(s.w[1], W); w++) cells.push(val(u, w)); });
  const key = isRate ? 'r' : 'c';
  // ตารางเป็นค่ารายสัปดาห์ (คนละขนาดกับแผนที่ที่เป็นยอดรวม) จึงใช้สเกลอัตโนมัติเสมอ
  const sc = scaleFor(cells, null, redRamp);
  const br = sc.br;
  // สีสองขั้ว: เทียบค่ามัธยฐาน 5 ปีของสัปดาห์และพื้นที่เดียวกัน (ไม่มีข้อมูลย้อนหลัง -> ใช้สีตามจำนวน)
  const useMed = colorMode === 'med' && !!r.histAW;
  const soft = softDiverging(), ink = softInk();
  const medClass = (u, w) => {
    if (w >= incFrom) return 3;                                  // ยังรายงานไม่ครบ ไม่นำมาเทียบ
    const c = u.wk[w], md = u.med[w];
    if (!isFinite(md) || (c < 2 && md < 2)) return 3;            // ยอดน้อยมาก ถือว่าใกล้เคียง
    return ratioClass(md > 0 ? c / md : Infinity);
  };
  last = { rows, s, level, W, isRate };
  const weeks = [];
  for (let w = s.w[0]; w <= Math.min(s.w[1], W); w++) weeks.push(w);
  const f = isRate ? (v) => (v >= 100 ? fmt(v) : fmt1(v)) : fmt;
  const nameW = 150;
  const lvlName = { zone: 'เขตสุขภาพ', prov: 'จังหวัด', amp: 'อำเภอ' }[level];
  const table = h('table', { class: 'tbl heat' },
    h('thead', null, h('tr', null,
      h('th', { class: 'l stick', style: { minWidth: nameW + 'px' } }, lvlName),
      h('th', { class: 'stick2', style: { left: nameW + 'px', minWidth: '80px' } }, isRate ? 'อัตรารวม' : 'รวม'),
      weeks.map((w) => h('th', { class: 'c', title: `สัปดาห์ที่ ${w}${w >= incFrom ? ' (ยังรายงานไม่ครบ)' : ''}` }, String(w))))),
    h('tbody', null, rows.map((u) => h('tr', null,
      h('td', { class: 'l stick', style: { minWidth: nameW + 'px', maxWidth: nameW + 'px', overflow: 'hidden', textOverflow: 'ellipsis' } },
        level === 'amp' && A.amp[u.idx[0]].x ? u.name : h('button', { class: 'link', onclick: () => drill(u, level) }, u.name)),
      h('td', { class: 'stick2', style: { left: nameW + 'px', fontWeight: 600 } }, isRate ? fmtRate(rate(u.tot, u.pop)) : fmt(u.tot)),
      weeks.map((w) => {
        const v = val(u, w);
        let style;
        if (useMed) {
          style = { background: soft[medClass(u, w)], color: v ? ink : 'var(--text-3)' };
        } else {
          const k = classOf(v, br);
          style = k >= 0 ? { background: sc.colors[Math.min(k, sc.colors.length - 1)], color: sc.inks[Math.min(k, sc.inks.length - 1)] } : { color: 'var(--text-3)' };
        }
        return h('td', {
          class: 'c' + (w >= incFrom ? ' inc' : ''),
          style,
          'data-u': u.key, 'data-w': w,
        }, v ? f(v) : '0');
      })))));
  table.addEventListener('pointerover', (e) => {
    const td = e.target.closest('td.c');
    if (!td) return hideTip();
    const u = rows.find((x) => x.key === td.dataset.u), w = +td.dataset.w;
    showTip(`<div class="tt-t">${u.name} · สัปดาห์ที่ ${w}</div>${ttRow('ผู้ป่วย', fmt(u.wk[w]))}${ttRow('อัตราต่อแสน', fmtRate(rate(u.wk[w], u.pop)))}${isFinite(u.med[w]) ? ttRow(`ค่ามัธยฐาน ${D.nh} ปี`, fmt(u.med[w])) + ttRow('เท่าของค่ามัธยฐาน', u.med[w] > 0 ? fmt2(u.wk[w] / u.med[w]) : u.wk[w] ? 'ใหม่' : '–') : ''}${w >= incFrom ? '<div style="color:var(--text-3)">ยังรายงานไม่ครบ</div>' : ''}`, e);
  });
  table.addEventListener('pointermove', (e) => { if (e.target.closest('td.c')) moveTip(e); });
  table.addEventListener('pointerleave', hideTip);
  el.tbl.replaceChildren(table);
  const MED_LBL = ['< 0.5', '0.5–0.65', '0.65–0.8', '0.8–1.2', '1.2–1.5', '1.5–2', '≥ 2'];
  const steps = useMed
    ? soft.map((c, i) => h('span', null, h('i', { style: { background: c, border: '1px solid var(--line)' } }), h('em', null, MED_LBL[i])))
    : sc.colors.map((c, i) => h('span', null, h('i', { style: { background: c } }), h('em', null, i === 0 ? `≤ ${f(br[0])}` : i === sc.colors.length - 1 ? `${sc.custom ? '≥' : '>'} ${f(br[i - 1])}` : `${f(br[i - 1])}–${f(br[i])}`)));
  el.legend.replaceChildren(
    useMed ? h('span', null, `เท่าของค่ามัธยฐาน ${D.nh} ปี`) : '',
    h('div', { class: 'steps' }, steps),
    useMed ? h('span', null, 'น้ำเงิน = ต่ำกว่าปกติ · ขาว = ใกล้เคียง · แดง = สูงกว่าปกติ (ช่องที่ผู้ป่วยและค่ามัธยฐานน้อยกว่า 2 ราย เป็นสีขาว)') : '',
    colorMode === 'med' && !r.histAW ? h('span', null, '· ไม่มีค่ามัธยฐานเมื่อกรองอายุ/สัญชาติ/แผนการรักษา จึงแสดงสีตามจำนวน') : '',
    m.lag_weeks ? h('span', { html: `<span style="display:inline-block;width:14px;height:10px;background:repeating-linear-gradient(135deg,transparent 0 3px,rgba(214,162,28,.45) 3px 5px);margin-right:4px;vertical-align:-1px"></span>${m.lag_weeks} สัปดาห์ล่าสุด รายงานยังไม่ครบ` }) : '',
    '');

  // แผนที่: ยอดรวมในช่วงสัปดาห์
  const mapLevel = s.prov ? 'amp' : 'prov';
  const vals = new Map(), info = new Map();
  const mu = mapLevel === 'prov'
    ? A.prov.map((p, pi) => (p.x ? null : { code: p.c, name: p.n, idx: D.provAmps[pi] })).filter(Boolean)
    : D.provAmps[D.provByCode.get(s.prov)].filter((i) => !A.amp[i].x).map((i) => ({ code: A.amp[i].c, name: 'อ.' + A.amp[i].n, idx: [i] }));
  for (const u of mu) {
    const c = sumIdx(r.byArea, u.idx), p = sumIdx(cf.pop, u.idx);
    vals.set(u.code, isRate ? rate(c, p) : c);
    info.set(u.code, { name: u.name, c, p });
  }
  let sel = new Set();
  if (cf.area && mapLevel === 'prov') mu.forEach((u) => { if (u.idx.some((i) => cf.area[i])) sel.add(u.code); });
  if (s.amp) sel = new Set([s.amp]);
  el.mapScale.replaceChildren(scaleButton(key, () => [...vals.values()]));
  drawMap(el.map, {
    level: mapLevel, prov: s.prov || undefined, values: vals, sel, focus: s.zone !== '' && !s.prov ? sel : null, dimOthers: mapLevel === 'prov',
    fmt: isRate ? fmtRate : compact, custom: s.mapScale[key], legend: isRate ? 'อัตรารวมต่อแสน' : 'ผู้ป่วยรวม',
    tip: (code) => { const x = info.get(code); return x ? `<div class="tt-t">${x.name}</div>${ttRow('ผู้ป่วย', fmt(x.c))}${ttRow('อัตราต่อแสน', fmtRate(rate(x.c, x.p)))}` : code; },
    onClick: (code) => {
      const s = st.get();
      if (mapLevel === 'prov') st.set(s.prov === code ? { prov: '', amp: '' } : { prov: code, amp: '', zone: String(A.prov[D.provByCode.get(code)].z), spreadLevel: 'amp' });
      else st.set({ amp: s.amp === code ? '' : code });
    },
  });
}

function drill(u, level) {
  const A = D.meta.areas;
  if (level === 'zone') st.set({ zone: u.code, prov: '', amp: '', spreadLevel: 'prov' });
  else if (level === 'prov') st.set({ prov: u.code, amp: '', zone: String(A.prov[D.provByCode.get(u.code)].z), spreadLevel: 'amp' });
  else st.set({ amp: st.get().amp === u.code ? '' : u.code });
}

function csv() {
  const { rows, W, level } = last;
  const weeks = Array.from({ length: W }, (_, i) => i + 1);
  const header = ['ระดับ', 'รหัส', 'พื้นที่', 'ประชากร', 'รวม', ...weeks.map((w) => `สัปดาห์ ${w}`), ...weeks.map((w) => `สูงกว่ามัธยฐาน สัปดาห์ ${w}`)];
  return [header, rows.map((u) => [level, u.code, u.name, u.pop, u.tot, ...weeks.map((w) => u.wk[w]), ...weeks.map((w) => u.over[w])])];
}
