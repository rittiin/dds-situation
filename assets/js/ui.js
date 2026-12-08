// ส่วนประกอบหน้าจอ: แถบตัวกรอง, ตัวเลือกโรค, พื้นที่, ช่วงสัปดาห์, ตัวกรองเพิ่มเติม, คำแนะนำ
import { $, h, icon, fmt, niceCeil, toast, weekDates } from './util.js';
import { D, dzName } from './data.js';
import * as st from './state.js';
import { tr, tv, nm, yr, EN, LOCALE, MONTHS } from './i18n.js';

// ---------- popover ----------
let openPop = null;
export function closePop() {
  if (openPop) { openPop.pop.remove(); openPop.scrim.remove(); openPop = null; }
}
export function popover(anchor, content, { width } = {}) {
  closePop();
  const scrim = h('div', { class: 'scrim', onclick: closePop });
  const pop = h('div', { class: 'pop', role: 'dialog' }, content);
  if (width) pop.style.width = `min(${width}px, calc(100vw - 24px))`;
  document.body.append(scrim, pop);
  const r = anchor.getBoundingClientRect();
  const pw = pop.offsetWidth;
  let x = Math.min(r.left, innerWidth - pw - 12);
  pop.style.left = Math.max(12, x) + 'px';
  // ความสูงไม่เกินพื้นที่ที่เหลือบนจอ (ปุ่มด้านล่าง เช่น ใช้ตัวกรอง ต้องมองเห็นเสมอ ทุกขนาดจอ)
  const vh = window.visualViewport ? visualViewport.height : innerHeight;
  const below = vh - r.bottom, above = r.top;
  if (innerWidth <= 640) {                                     // มือถือ: แผ่นเลื่อนขึ้นจากล่างจอ ปุ่มอยู่ล่างสุดเสมอ
    pop.classList.add('sheet');
    Object.assign(pop.style, { left: '8px', right: '8px', top: 'auto', bottom: '8px', width: 'auto', maxHeight: Math.round(vh * 0.86) + 'px' });
  } else if (below > 360 || below >= above) {
    pop.style.top = r.bottom + 6 + 'px';
    pop.style.maxHeight = Math.max(220, below - 18) + 'px';
  } else {
    pop.style.bottom = innerHeight - r.top + 6 + 'px';
    pop.style.maxHeight = Math.max(220, above - 18) + 'px';
  }
  if (pop.getBoundingClientRect().bottom > vh - 6) {             // จอเตี้ยมาก: ชิดบนสุดแล้วใช้ทั้งจอ
    pop.style.top = '12px'; pop.style.bottom = 'auto'; pop.style.maxHeight = vh - 24 + 'px';
  }
  openPop = { pop, scrim };
  const first = pop.querySelector('input[type=search], input, button');
  if (first && matchMedia('(pointer: fine)').matches) first.focus();
  return pop;
}
addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });

// ---------- สเกลสีแผนที่ ----------
const MEASURE_UNIT = EN
  ? { r: 'rate per 100,000', c: 'cases', d: 'deaths', m: 'mortality rate per 100,000' }
  : { r: 'อัตราต่อแสนประชากร', c: 'จำนวนผู้ป่วย (ราย)', d: 'จำนวนผู้เสียชีวิต (ราย)', m: 'อัตราตายต่อแสนประชากร' };
/**
 * ปุ่ม "สเกลสี" · key = ค่าที่แสดง (r/c/d) · values() = ค่าบนแผนที่ปัจจุบัน (ใช้เสนอค่าขอบบน)
 */
export function scaleButton(key, values) {
  const cur = st.get().mapScale[key];
  const b = h('button', { class: 'info-btn' + (cur ? ' on' : ''), title: tr('กำหนดช่วงสีของแผนที่', 'Set the map colour scale'), html: `${icon('layers')}${cur ? tr('สเกลกำหนดเอง', 'Custom scale') : tr('สเกลอัตโนมัติ', 'Auto scale')}` });
  b.addEventListener('click', () => scalePicker(b, key, values()));
  return b;
}
function scalePicker(anchor, key, vals) {
  const cur = st.get().mapScale[key];
  const pos = vals.filter((v) => v > 0).sort((a, b) => a - b);
  const p95 = pos.length ? pos[Math.floor(pos.length * 0.95)] : 1;
  const max = pos.length ? pos[pos.length - 1] : 1;
  let lo = cur?.lo ?? 0, hi = cur?.hi ?? niceCeil(p95), n = cur?.n ?? 5;
  const inLo = h('input', { type: 'number', min: 0, step: 'any', value: lo, class: 'num-in', 'aria-label': tr('ขอบล่าง', 'Lower bound') });
  const inHi = h('input', { type: 'number', min: 0, step: 'any', value: hi, class: 'num-in', 'aria-label': tr('ขอบบน', 'Upper bound') });
  const nSeg = h('div');
  const preview = h('div', { class: 'scale-preview' });
  const err = h('div', { class: 'note', style: { color: 'var(--critical-ink)' } });
  const draw = () => {
    lo = +inLo.value; hi = +inHi.value;
    nSeg.replaceChildren(seg([[3, '3'], [4, '4'], [5, '5'], [6, '6']], n, (v) => { n = v; draw(); }, tr('จำนวนช่วง', 'Classes')));
    if (!(hi > lo) || lo < 0) { err.textContent = tr('ขอบบนต้องมากกว่าขอบล่าง และขอบล่างต้องไม่ติดลบ', 'Upper bound must exceed lower bound, and lower bound cannot be negative'); preview.replaceChildren(); return; }
    err.textContent = '';
    const step = (hi - lo) / n, f = (v) => (Math.abs(v) >= 100 || Number.isInteger(v) ? fmt(v) : (Math.round(v * 100) / 100).toLocaleString(LOCALE));
    const rows = Array.from({ length: n }, (_, i) => {
      const a = lo + step * i, z = lo + step * (i + 1);
      return i === 0 ? `≤ ${f(z)}` : i === n - 1 ? `≥ ${f(a)}` : `${f(a)}–${f(z)}`;
    });
    preview.replaceChildren(h('span', null, tr('ช่วงที่ได้: ', 'Classes: ')), ...rows.map((t) => h('b', null, t)), h('span', null, tr('· 0 = ไม่มีรายงาน', '· 0 = no reports')));
  };
  inLo.addEventListener('input', draw);
  inHi.addEventListener('input', draw);
  draw();
  popover(anchor, [
    h('div', { class: 'pop-head', html: `${icon('layers')} ${tr('สเกลสีแผนที่', 'Map colour scale')}` },
      h('button', { class: 'mini-btn', 'aria-label': tr('ปิด', 'Close'), html: icon('x'), onclick: closePop })),
    h('div', { class: 'note', style: { marginTop: 0 } }, tr(`ค่าที่แสดง: ${MEASURE_UNIT[key]} · ค่าบนแผนที่ตอนนี้สูงสุด ${fmt(max)}`, `Showing: ${MEASURE_UNIT[key]} · current map maximum ${fmt(max)}`)),
    h('div', { class: 'scale-grid' },
      h('label', null, h('span', { class: 'fb-label' }, tr('ขอบล่าง', 'Lower bound')), inLo),
      h('label', null, h('span', { class: 'fb-label' }, tr('ขอบบน', 'Upper bound')), inHi),
      h('div', null, h('span', { class: 'fb-label' }, tr('จำนวนช่วง', 'Classes')), nSeg)),
    preview, err,
    h('div', { class: 'note', style: { marginTop: 0 } }, tr('แบ่งช่วงเท่ากันระหว่างขอบล่างและขอบบน ค่าที่ต่ำกว่าขอบล่างอยู่ช่วงแรก ค่าที่เกินขอบบนอยู่ช่วงสุดท้าย · ใช้กับแผนที่ทุกหน้าที่แสดงค่าเดียวกัน', 'Equal-width classes between the bounds; values below the lower bound go in the first class and values above the upper bound in the last · applies to every map showing the same measure')),
    h('div', { class: 'pick-foot' },
      h('button', { class: 'btn ghost', onclick: () => { st.set({ mapScale: { ...st.get().mapScale, [key]: null } }); closePop(); } }, tr('กลับเป็นอัตโนมัติ', 'Reset to auto')),
      h('button', { class: 'btn primary', onclick: () => {
        if (!(hi > lo) || lo < 0) return;
        st.set({ mapScale: { ...st.get().mapScale, [key]: { lo, hi, n } } });
        closePop();
      } }, tr('ใช้สเกลนี้', 'Apply scale'))),
  ], { width: 420 });
}

// ---------- ตัวเลือกโรค ----------
/**
 * opts: {selected[], multi, onApply(keys), list?: keys ที่เลือกได้, counts?: (k)=>n}
 */
export function diseasePicker(anchor, opts) {
  const m = D.meta;
  const allow = opts.list ? new Set(opts.list) : null;
  const items = m.diseases.filter((d) => !allow || allow.has(d.k));
  let sel = new Set(opts.selected);
  let grp = -1, q = '';
  const dt = st.get().dt;
  const list = h('div', { class: 'pick-list' });
  const info = h('span', { class: 'info' });
  const groups = h('div', { class: 'pick-groups' });
  const gs = [-1, ...new Set(items.map((d) => d.g))].sort((a, b) => a - b);
  const drawGroups = () => {
    groups.replaceChildren(...gs.map((g) => h('button', {
      class: g === grp ? 'on' : '', onclick: () => { grp = g; drawGroups(); draw(); },
    }, g < 0 ? tr('ทั้งหมด', 'All') : tv(m.groups[g]))));
  };
  const draw = () => {
    const qq = q.trim().toLowerCase();
    const rows = items.filter((d) => (grp < 0 || d.g === grp) &&
      (!qq || d.th.toLowerCase().includes(qq) || d.en.toLowerCase().includes(qq) || d.k === qq));
    list.replaceChildren(...rows.map((d) => {
      const n = opts.counts ? opts.counts(d.k) : (d[dt] || d.o)[0];
      const inp = h('input', { type: opts.multi ? 'checkbox' : 'radio', name: 'dzp', checked: sel.has(d.k) });
      const row = h('label', { class: 'pick-item' }, inp,
        h('span', { class: 'nm' }, EN ? d.en : d.th, h('small', null, EN ? `${d.th} · code ${d.k}` : `${d.en} · รหัส ${d.k}`)),
        h('span', { class: 'ct' }, fmt(n)));
      inp.addEventListener('change', () => {
        if (!opts.multi) { opts.onApply([d.k]); closePop(); return; }
        inp.checked ? sel.add(d.k) : sel.delete(d.k);
        foot();
      });
      return row;
    }));
    if (!rows.length) list.append(h('div', { class: 'empty' }, tr('ไม่พบโรคที่ค้นหา', 'No matching disease')));
  };
  const foot = () => { info.textContent = opts.multi ? tr(`เลือก ${sel.size} โรค (รวมยอด)`, `${sel.size} selected (summed)`) : ''; };
  const search = h('input', { type: 'search', placeholder: tr('ค้นหาชื่อโรค ไทย/อังกฤษ หรือรหัส 506', 'Search disease name (English/Thai) or 506 code'), oninput: (e) => { q = e.target.value; draw(); } });
  const content = [
    h('div', { class: 'pop-head', html: `${icon('virus')} ${tr('เลือกโรค', 'Select disease')}` },
      h('button', { class: 'mini-btn', 'aria-label': tr('ปิด', 'Close'), html: icon('x'), onclick: closePop })),
    h('label', { class: 'search', html: icon('search') }, search),
    groups, list,
  ];
  if (opts.multi) {
    content.push(h('div', { class: 'pick-foot' }, info,
      h('button', { class: 'btn ghost', onclick: () => { sel.clear(); draw(); foot(); } }, tr('ล้าง', 'Clear')),
      h('button', { class: 'btn', onclick: () => { items.forEach((d) => sel.add(d.k)); draw(); foot(); } }, tr('เลือกทั้งหมด', 'Select all')),
      h('button', { class: 'btn primary', onclick: () => { if (sel.size) { opts.onApply([...sel]); closePop(); } } }, tr('ใช้ตัวกรอง', 'Apply')))); 
  }
  drawGroups(); draw(); foot();
  popover(anchor, content, { width: 460 });
}

// ---------- พื้นที่: เขต > จังหวัด > อำเภอ ----------
export function areaSelects(val, onChange, { compact = false, zones = true } = {}) {
  const A = D.meta.areas;
  const mk = (label, ic, options, value, disabled, on) => {
    const sel = h('select', { class: 'fb-select', disabled, 'aria-label': label, onchange: (e) => on(e.target.value) },
      options.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
    return h('div', null, h('span', { class: 'fb-label', html: `${icon(ic)}${label}` }), sel);
  };
  const provs = A.prov.filter((p) => !p.x && (val.zone === '' || p.z === +val.zone));
  const pi = val.prov ? D.provByCode.get(val.prov) : -1;
  const amps = pi >= 0 ? D.provAmps[pi].map((i) => A.amp[i]).filter((a) => !a.x) : [];
  const parts = [];
  if (zones) {
    parts.push(mk(tr('เขตสุขภาพ', 'Health region'), 'layers', [['', tr('ทั้งประเทศ', 'Thailand')], ...A.zones.map((z, i) => [String(i), tv(z)])], val.zone, false,
      (v) => onChange({ zone: v, prov: '', amp: '' })));
  }
  parts.push(mk(tr('จังหวัด', 'Province'), 'pin', [['', tr('ทุกจังหวัด', 'All provinces')], ...provs.map((p) => [p.c, nm(p)]).sort((x, y) => (EN ? x[1].localeCompare(y[1]) : 0))], val.prov, false,
    (v) => onChange({ prov: v, amp: '', zone: v ? String(A.prov[D.provByCode.get(v)].z) : val.zone })));
  parts.push(mk(tr('อำเภอ', 'District'), 'pin', [['', pi >= 0 ? tr('ทุกอำเภอ', 'All districts') : '—'], ...amps.map((a) => [a.c, nm(a)])], val.amp, pi < 0,
    (v) => onChange({ amp: v })));
  return h('div', { class: 'fb-field fb-area' + (compact ? ' compact' : '') }, parts);
}

export function areaLabel(v) {
  const A = D.meta.areas;
  if (v.amp) { const a = A.amp[D.ampByCode.get(v.amp)]; const p = A.prov[D.provByCode.get(a.p)]; return tr(`อ.${a.n} จ.${p.n}`, `${nm(a)}, ${nm(p)}`); }
  if (v.prov) { const p = A.prov[D.provByCode.get(v.prov)]; return tr(`จ.${p.n}`, nm(p)); }
  if (v.zone !== '' && v.zone != null) return tv(A.zones[+v.zone]);
  return tr('ทั้งประเทศ', 'Thailand');
}

// ---------- ช่วงสัปดาห์ ----------
/** ช่วงสัปดาห์ระบาดวิทยา: dropdown "ตั้งแต่" / "ถึง" (แต่ละตัวเลือกบอกช่วงวันที่ของสัปดาห์) */
export function weekRange(w, max, onChange) {
  const be = D.meta.year;
  // ป้ายสั้น: "สัปดาห์ 10 (1–7 มี.ค.)" · ข้ามเดือน: "(28 ก.พ.–6 มี.ค.)"
  const short = (x) => {
    const [d0, d1] = weekDates(be, x);
    const a0 = `${d0.getUTCDate()}`, m0 = MONTHS[d0.getUTCMonth()], m1 = MONTHS[d1.getUTCMonth()];
    return m0 === m1 ? `${a0}–${d1.getUTCDate()} ${m1}` : `${a0} ${m0}–${d1.getUTCDate()} ${m1}`;
  };
  const opt = (x, sel) => h('option', { value: x, selected: x === sel, title: short(x) }, `${x} · ${startDay(x)}`);
  const startDay = (x) => { const d = weekDates(be, x)[0]; return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
  const lo = Math.max(1, Math.min(w[0], max)), hi = Math.max(lo, Math.min(w[1], max));
  const list = Array.from({ length: max }, (_, i) => i + 1);
  const a = h('select', { class: 'fb-select wk-sel', 'aria-label': tr('ตั้งแต่สัปดาห์', 'From week') }, list.map((x) => opt(x, lo)));
  const b = h('select', { class: 'fb-select wk-sel', 'aria-label': tr('ถึงสัปดาห์', 'To week') }, list.map((x) => opt(x, hi)));
  const commit = () => {
    let x = +a.value, y = +b.value;
    if (x > y) [x, y] = [y, x];                     // เลือกกลับด้าน -> สลับให้
    onChange([x, y]);
  };
  a.title = `${tr('ตั้งแต่สัปดาห์', 'From week')} ${lo} (${short(lo)})`;
  b.title = `${tr('ถึงสัปดาห์', 'To week')} ${hi} (${short(hi)})`;
  a.addEventListener('change', commit);
  b.addEventListener('change', commit);
  const all = lo === 1 && hi === max;
  // ป้ายบนหัวช่อง: เลือกครบ = "ทั้งหมด" · เลือกบางช่วง = ปุ่ม "ทั้งปี" (ไม่เพิ่มความกว้างช่อง)
  const tag = all ? h('em', { class: 'wk-all' }, tr('ทั้งหมด', 'all'))
    : h('button', { class: 'wk-all wk-reset', type: 'button', title: tr('เลือกทุกสัปดาห์', 'Select all weeks'), onclick: () => onChange([1, max]) }, tr('ทั้งปี', 'All weeks'));
  // "ล่าสุด" = 4 สัปดาห์ล่าสุด (ตรงกับช่วงที่การ์ดเทียบค่ามัธยฐานใช้)
  const L = [Math.max(1, max - 3), max];
  const isLatest = lo === L[0] && hi === L[1];
  const latest = isLatest ? h('em', { class: 'wk-all' }, tr('ล่าสุด', 'latest'))
    : h('button', { class: 'wk-all wk-reset', type: 'button', title: tr(`4 สัปดาห์ล่าสุด (สัปดาห์ ${L[0]}–${L[1]})`, `Latest 4 weeks (weeks ${L[0]}–${L[1]})`), onclick: () => onChange(L) }, tr('ล่าสุด', 'Latest'));
  return h('div', { class: 'fb-field fb-week' },
    h('span', { class: 'fb-label' }, h('span', { html: `${icon('calendar')}${tr('สัปดาห์ระบาดวิทยา', 'Epidemiological week')}` }), tag, latest),
    h('div', { class: 'wk' }, a, h('span', { class: 'wk-lbl' }, '–'), b));
}

export function seg(options, value, onChange, label) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': label },
    options.map(([v, t]) => h('button', { class: v === value ? 'on' : '', 'aria-pressed': v === value, onclick: () => onChange(v) }, t)));
}

export function toggles(options, selected, onChange) {
  const set = new Set(selected);
  return h('div', { class: 'toggles' }, options.map((t, i) => h('button', {
    class: set.has(i) ? 'on' : '', 'aria-pressed': set.has(i),
    onclick: (e) => {
      set.has(i) ? set.delete(i) : set.add(i);
      e.currentTarget.classList.toggle('on');
      onChange([...set].sort((x, y) => x - y));
    },
  }, t)));
}

// ---------- ตัวกรองเพิ่มเติม ----------
export function morePanel(anchor, { tambonDims } = {}) {
  const m = D.meta, s = st.get();
  const A = m.areas;
  const draw = () => {
    const s = st.get();
    const groups = [
      [tr('กลุ่มอายุ', 'Age group'), 'users', toggles(m.dims.age.map(tv), s.age, (v) => st.set({ age: v }))],
      [tr('สัญชาติ', 'Nationality'), 'globe', toggles(m.dims.nation.map(tv), s.nat, (v) => st.set({ nat: v }))],
      [tr('แผนการรักษา', 'Patient type'), 'bed', toggles(m.dims.ptype.map((p) => p === 'OPD' ? tr('ผู้ป่วยนอก (OPD)', 'Outpatient (OPD)') : p === 'IPD' ? tr('ผู้ป่วยใน (IPD)', 'Inpatient (IPD)') : tv(p)), s.pt, (v) => st.set({ pt: v }))],
    ];
    if (tambonDims) {
      groups.splice(1, 0, [tr('เพศ', 'Sex'), 'gender', toggles(tambonDims.gender.map(tv), s.tb.sex, (v) => st.set({ tb: { ...st.get().tb, sex: v } }))]);
    } else {
      if (A.border.length) {
        groups.push([tr('พื้นที่ชายแดน', 'Border area'), 'border', h('select', { class: 'fb-select', style: { maxWidth: '100%' }, onchange: (e) => st.set({ border: e.target.value }) },
          [['', tr('ทั้งหมด', 'All')], ...A.border.map((b, i) => [String(i), tv(b)])].map(([v, t]) => h('option', { value: v, selected: v === s.border }, t)))]);
      }
    }
    return groups.map(([t, ic, el]) => h('div', { class: 'opt-group' }, h('span', { class: 'fb-label', html: icon(ic) + t }), el));
  };
  popover(anchor, [
    h('div', { class: 'pop-head', html: `${icon('filter')} ${tr('ตัวกรองเพิ่มเติม', 'More filters')}` },
      h('button', { class: 'mini-btn', 'aria-label': tr('ปิด', 'Close'), html: icon('x'), onclick: closePop })),
    h('div', { class: 'pop-body', style: { display: 'flex', flexDirection: 'column', gap: '14px' } }, draw()),
    h('div', { class: 'pick-foot' },
      h('span', { class: 'info' }, tr('ไม่เลือก = ทั้งหมด · มีผลทุกหน้า', 'None selected = all · applies to every page')),
      h('button', { class: 'btn ghost', onclick: () => { st.reset(['age', 'pt', 'nat', 'border']); if (tambonDims) st.set({ tb: { ...st.get().tb, sex: [] } }); closePop(); } }, tr('ล้าง', 'Clear')),
      h('button', { class: 'btn primary', onclick: closePop }, tr('เสร็จ', 'Done'))),
  ], { width: 420 });
}

// ---------- ชิปแสดงตัวกรองที่ใช้อยู่ ----------
export function chipsFor(s, { skipArea = false, tambonDims } = {}) {
  const m = D.meta, A = m.areas;
  const out = [];
  const chip = (txt, onX) => h('span', { class: 'chip' }, txt, h('button', { 'aria-label': tr('ลบตัวกรอง ', 'Remove filter ') + txt, html: icon('x'), onclick: onX }));
  if (!skipArea && (s.zone !== '' || s.prov || s.amp)) out.push(chip(areaLabel(s), () => st.set({ zone: '', prov: '', amp: '' })));
  const list = (key, names, prefix) => {
    if (!s[key].length) return;
    out.push(chip(`${prefix}: ${s[key].map((i) => tv(names[i])).join(', ')}`, () => st.set({ [key]: [] })));
  };
  list('age', m.dims.age, tr('อายุ', 'Age'));
  list('nat', m.dims.nation, tr('สัญชาติ', 'Nationality'));
  list('pt', m.dims.ptype, tr('แผนการรักษา', 'Patient type'));
  if (tambonDims && s.tb.sex.length) out.push(chip(`${tr('เพศ', 'Sex')}: ${s.tb.sex.map((i) => tv(tambonDims.gender[i])).join(', ')}`, () => st.set({ tb: { ...s.tb, sex: [] } })));
  if (!tambonDims) {
    if (s.border !== '') out.push(chip(tv(A.border[+s.border]), () => st.set({ border: '' })));
  }
  return out;
}

// ---------- กลุ่มโรค ----------
/** เลือกกลุ่มโรค = เลือกทุกโรคในกลุ่ม (รวมยอด) */
export function groupField(keys, onPick) {
  const m = D.meta;
  const of = (g) => m.diseases.filter((d) => d.g === g).map((d) => d.k);
  const cur = m.groups.findIndex((_, g) => { const ks = of(g); return ks.length === keys.length && ks.every((k) => keys.includes(k)); });
  const all = m.diseases.map((d) => d.k);
  const isAll = keys.length === all.length;
  const sel = h('select', { class: 'fb-select fb-group', 'aria-label': tr('กลุ่มโรค', 'Disease group'), onchange: (e) => {
    if (e.target.value === 'all') onPick(all);
    else if (e.target.value !== '') onPick(of(+e.target.value));
  } },
    h('option', { value: '', selected: cur < 0 && !isAll }, cur < 0 && !isAll ? tr('เลือกรายโรค', 'Individual diseases') : '—'),
    h('option', { value: 'all', selected: isAll }, tr(`ทุกโรค (ทั้งหมด ${all.length} โรค)`, `All diseases (${all.length})`)),
    m.groups.map((g, i) => h('option', { value: String(i), selected: i === cur && !isAll }, `${tv(g)} (${of(i).length})`)));
  return h('div', { class: 'fb-field' }, h('span', { class: 'fb-label', html: `${icon('layers')}${tr('กลุ่มโรค', 'Disease group')}` }), sel);
}

// ---------- แถบตัวกรองหลัก ----------
/** cfg: {dz: 'multi'|false, area: bool, week: bool, dt: bool, more: bool, extra: [els], tambonDims} */
export function filterBar(cfg) {
  const s = st.get(), m = D.meta;
  const bar = $('#filterbar');
  const row = h('div', { class: 'fb-row' });
  if (cfg.dz) {
    const keys = cfg.dzKeys ? cfg.dzKeys(s) : s.dz;
    const btn = h('button', { class: 'fb-btn', 'aria-haspopup': 'dialog' },
      h('span', { class: 'val' }, keys.length ? (keys.length === m.diseases.length ? tr(`ทุกโรค (${keys.length})`, `All diseases (${keys.length})`) : keys.length === 1 ? dzName(keys[0]) : `${dzName(keys[0])} +${keys.length - 1}`) : tr('เลือกโรค', 'Select disease')),
      h('span', { html: icon('chev') }));
    btn.addEventListener('click', () => diseasePicker(btn, {
      multi: true, selected: keys, list: cfg.dzList, counts: cfg.dzCounts,
      onApply: (k) => (cfg.onDz ? cfg.onDz(k) : st.set({ dz: k })),
    }));
    if (cfg.group !== false) row.append(groupField(keys, cfg.onDz || ((k) => st.set({ dz: k }))));
    row.append(h('div', { class: 'fb-field' }, h('span', { class: 'fb-label', html: `${icon('virus')}${tr('โรค', 'Disease')}` }), btn));
  }
  if (cfg.areaEl) row.append(cfg.areaEl);
  else if (cfg.area) row.append(areaSelects(s, (p) => st.set(p)));
  if (cfg.week) row.append(weekRange(s.w, Math.max(1, cfg.weekMax || m.week_max), (w) => st.set({ w })));
  if (cfg.dt) {
    row.append(h('div', { class: 'fb-field' },
      h('span', { class: 'fb-label', html: `${icon('calendar')}${tr('นับตามวัน/สถานที่', 'Count by date/place of')}` }),
      seg([['o', tr('เริ่มป่วย', 'Onset')], ['r', tr('รายงาน', 'Report')]], s.dt, (v) => {
        if (v === st.get().dt) return;
        st.set({ dt: v });
        toast(v === 'o'
          ? tr('เปลี่ยนเป็น นับตามวันและสถานที่เริ่มป่วย', 'Switched to counting by onset date & place')
          : tr('เปลี่ยนเป็น นับตามวันและสถานที่รายงาน · ตัวเลขจะต่างจากแบบเริ่มป่วย', 'Switched to counting by report date & place · numbers differ from onset-based counts'));
        flashDt();
      }, tr('นับตามวันและสถานที่', 'Count by date and place'))));
  }
  dtBanner(cfg.dt ? s.dt : null);
  (cfg.extra || []).forEach((e) => row.append(e));
  const actions = h('div', { class: 'fb-actions' });
  if (cfg.more !== false) {
    const n = cfg.tambonDims ? [s.age.length, s.pt.length, s.nat.length, s.tb.sex.length].filter(Boolean).length : st.activeMore();
    const b = h('button', { class: 'btn', title: tr('อายุ สัญชาติ แผนการรักษา พื้นที่ชายแดน', 'Age, nationality, patient type, border area'), html: `${icon('filter')}${tr('ตัวกรอง', 'Filters')}${n ? ` <span class="badge">${n}</span>` : ''}` });
    b.addEventListener('click', () => morePanel(b, { tambonDims: cfg.tambonDims }));
    actions.append(b);
  }
  row.append(actions);
  actions.append(h('button', { class: 'btn ghost', title: tr('ล้างตัวกรองทั้งหมด', 'Reset all filters'), 'aria-label': tr('ล้างตัวกรองทั้งหมด', 'Reset all filters'), html: icon('reset'), onclick: cfg.onReset || (() => st.reset(['dz', 'zone', 'prov', 'amp', 'w', 'age', 'pt', 'nat', 'border', 'dt'])) }));
  bar.replaceChildren(row, h('div', { class: 'chips' }, chipsFor(s, { skipArea: !cfg.area, tambonDims: cfg.tambonDims })));
  bar.hidden = false;
}

// ---------- แถบบอกแบบการนับ (เริ่มป่วย/รายงาน) ให้เห็นชัดบนหน้า ----------
function dtBanner(dt) {
  const el = $('#dt-banner');
  if (!el) return;
  if (!dt) { el.hidden = true; return; }
  const onset = dt === 'o';
  el.className = 'dt-banner ' + (onset ? 'onset' : 'report');
  el.replaceChildren(
    h('span', { class: 'dt-ic', html: icon(onset ? 'activity' : 'bed') }),
    h('span', { class: 'dt-txt', html: onset
      ? tr('กำลังแสดง: <b>นับตามวันและสถานที่เริ่มป่วย</b><span class="dt-more"> · ตามวันเริ่มมีอาการ และที่อยู่ขณะป่วย เหมาะดูการระบาด</span>',
        'Showing: <b>counts by onset date &amp; place</b><span class="dt-more"> · date of symptom onset and residence while ill — best for outbreaks</span>')
      : tr('กำลังแสดง: <b>นับตามวันและสถานที่รายงาน</b><span class="dt-more"> · ตามวันที่รายงานเข้าระบบ และที่ตั้งสถานพยาบาล ตัวเลขต่างจากแบบเริ่มป่วย</span>',
        'Showing: <b>counts by report date &amp; place</b><span class="dt-more"> · date reported and reporting facility — differs from onset-based counts</span>') }),
    onset ? '' : h('button', { class: 'dt-back', type: 'button', onclick: () => { st.set({ dt: 'o' }); toast(tr('เปลี่ยนเป็น นับตามวันและสถานที่เริ่มป่วย', 'Switched to counting by onset date & place')); flashDt(); } },
      tr('กลับไปนับตามวันเริ่มป่วย', 'Back to onset-based counts')));
  el.hidden = false;
}
function flashDt() {
  const el = $('#dt-banner');
  if (!el) return;
  el.classList.remove('flash');
  void el.offsetWidth;                          // เริ่มแอนิเมชันใหม่
  el.classList.add('flash');
}

// ---------- คำแนะนำ ----------
export function showHelp() {
  const m = D.meta;
  const dlg = $('#modal');
  dlg.replaceChildren(
    h('div', { class: 'modal-head' }, h('h2', { html: `${icon('bulb')}${tr('คำแนะนำการใช้งาน', 'User guide')}` }),
      h('button', { class: 'mini-btn', 'aria-label': tr('ปิด', 'Close'), html: icon('x'), onclick: () => dlg.close() })),
    h('div', {
      class: 'modal-body', html: EN ? helpEN(m) : `
      <h3>${icon('dashboard')}หน้ารายงาน</h3>
      <ul>
        <li><b>ภาพรวมทุกโรค</b> สัดส่วนตามกลุ่มโรค ปฏิทินเฝ้าระวังโรค (ฤดูกาลของโรค) ตารางเฝ้าระวังทุกโรคในพื้นที่ที่เลือก เรียงโรคที่สูงกว่าค่ามัธยฐานขึ้นก่อน พร้อมแนวโน้ม 16 สัปดาห์ และแผนภาพความร้อนโรค × สัปดาห์ (แดง = สูงกว่าค่ามัธยฐาน) คลิกชื่อโรคเพื่อดูรายละเอียด</li>
        <li><b>รายงานสถานการณ์โรค</b> มีพีระมิดอายุ-เพศ ลักษณะทางระบาดวิทยา (บุคคล เวลา สถานที่) และรายตำบล/หมู่บ้าน · ผู้ป่วยสะสม เทียบค่ามัธยฐาน 4 สัปดาห์ล่าสุด เทียบปีก่อน ผู้เสียชีวิต กราฟช่องทางระดับประจำถิ่น (รายสัปดาห์/สะสม) แผนที่ ตารางรายพื้นที่ พื้นที่ที่ต้องเฝ้าระวัง อายุ และลักษณะผู้ป่วย</li>
        <li><b>เปรียบเทียบแนวโน้ม</b> 3 แผง แต่ละแผงเลือกโรคและพื้นที่เอง ใช้เทียบโรค หรือเทียบพื้นที่ของโรคเดียวกัน</li>
        <li><b>เปรียบเทียบแผนที่</b> แผนที่ 3 โรคเคียงกัน ระดับจังหวัด/อำเภอ ใช้สเกลสีร่วมกันได้</li>
        <li><b>การกระจายรายสัปดาห์</b> ตารางพื้นที่ × สัปดาห์ จุดดำ = สูงกว่าค่ามัธยฐาน ${D.nh} ปีของสัปดาห์เดียวกัน</li>
        <li><b>รายวัน/รายสัปดาห์</b> กราฟผู้ป่วยรายวัน (ค่าเฉลี่ย 7 วัน) หรือรายสัปดาห์ · ตารางรายโรคแจกแจงรายวัน/สัปดาห์ · เปรียบเทียบรายสัปดาห์รายพื้นที่ · ผู้ป่วยรายจังหวัดแยกรายโรค</li>
        <li><b>รายงานระดับตำบล/หมู่บ้าน</b> อยู่ท้ายหน้ารายงานสถานการณ์โรค แสดงเมื่อเลือกจังหวัด</li>
      </ul>
      <h3>${icon('filter')}การใช้ตัวกรอง</h3>
      <ul>
        <li>ตัวกรองด้านบนมีผลกับทุกกราฟในหน้า และจำค่าไว้เมื่อเปลี่ยนหน้า</li>
        <li><b>โรค</b> เลือกได้หลายโรค ระบบจะรวมยอดให้ (เช่น ไข้เด็งกี + ไข้เลือดออก + ไข้เลือดออกช็อก)</li>
        <li><b>คลิกแผนที่หรือชื่อพื้นที่ในตาราง</b> เพื่อกรองพื้นที่นั้น คลิกซ้ำเพื่อยกเลิก</li>
        <li>ปุ่ม ${icon('share')} คัดลอกลิงก์ของมุมมองที่กรองไว้ ส่งให้ผู้อื่นเปิดดูแบบเดียวกันได้</li>
        <li>แต่ละกราฟมีปุ่ม ${icon('image')} บันทึกภาพ และ ${icon('sheet')} ดาวน์โหลดตาราง (เปิดด้วย Excel ได้)</li>
        <li><b>สเกลสีแผนที่</b> ปุ่ม ${icon('layers')} บนแผนที่: อัตโนมัติ (แบ่งตามข้อมูล) หรือกำหนดเอง (ขอบล่าง ขอบบน และจำนวนช่วง 3–6 ช่วง) จำแยกตามค่าที่แสดง ใช้กับแผนที่ทุกหน้า และติดไปกับลิงก์แชร์ · สีพื้นเทา = 0 ไม่มีรายงาน</li>
      </ul>
      <h3>${icon('info')}นิยามและข้อควรระวัง</h3>
      <ul>
        <li><b>อัตราป่วย/อัตราตาย</b> ต่อประชากรแสนคน ใช้ประชากรกลางปีรายอำเภอ (กรองอายุแล้วใช้ประชากรกลุ่มอายุนั้น)</li>
        <li><b>อัตราป่วยตาย</b> = ผู้เสียชีวิต ÷ ผู้ป่วย × 100</li>
        <li><b>ค่ามัธยฐาน ${D.nh} ปี</b> = ค่ากลางของผู้ป่วยในสัปดาห์เดียวกันของปี ${m.hist_years[0]}–${m.years[4]} · สถานะ "สูงกว่า" เมื่อ 4 สัปดาห์ล่าสุดที่รายงานครบ ≥ 1.2 เท่าของค่ามัธยฐาน (และผู้ป่วย ≥ 5 ราย)</li>
        <li><b>ช่องทางระดับประจำถิ่น</b> แถบเข้ม = ควอไทล์ที่ 1–3 ของ ${D.nh} ปี แถบจาง = ต่ำสุด–สูงสุด เส้นปีที่เลือกอยู่เหนือแถบเข้มต่อเนื่องหลายสัปดาห์ = สูงกว่าปกติ ควรตรวจสอบ</li>
        <li><b>โหมดสะสม</b> เทียบยอดสะสมตั้งแต่ต้นปีกับค่ามัธยฐานของยอดสะสม ${D.nh} ปี เหมาะดูว่าทั้งปีสูงหรือต่ำกว่าปกติ</li>
        ${m.lag_weeks ? `<li><b>${m.lag_weeks} สัปดาห์ล่าสุด</b> (แถบสีเหลือง) รายงานยังเข้าไม่ครบ ตัวเลขจะเพิ่มขึ้นอีก จึงไม่นำมาเทียบ</li>` : ''}
        <li><b>เลือกปี</b> ที่มุมขวาบน ดูข้อมูลย้อนหลังได้ทุกหน้า ค่ามัธยฐาน ${D.nh} ปีคำนวณจาก ${D.nh} ปีก่อนหน้าปีที่เลือก · รายตำบล/หมู่บ้านมีเฉพาะปีล่าสุด · อัตราป่วยใช้ประชากรกลางปีของปีนั้น (ปีที่ยังไม่มีข้อมูลประชากรใช้ปีล่าสุดที่มี)</li>
        <li>ระบบรายงานครอบคลุมสถานพยาบาลมากขึ้นทุกปี ค่ามัธยฐานของบางโรคจึงต่ำกว่าความจริง ควรอ่านร่วมกับยอดรายปี</li>
        <li>เมื่อกรองอายุ/สัญชาติ/แผนการรักษา ร่วมกับพื้นที่ จะไม่มีเส้นปีก่อนและค่ามัธยฐาน (ข้อมูลย้อนหลังไม่ได้แยกละเอียดระดับนั้น)</li>
      </ul>
      <h3>${icon('calendar')}ข้อมูล</h3>
      <p>ประมวลผลล่าสุด ${m.generated} น. · ถึงสัปดาห์ที่ ${m.week_max} ปี ${m.year}</p>
    ` }));
  dlg.showModal();
}

function helpEN(m) {
  const y0 = yr(m.hist_years[0]), y1 = yr(m.years[4]);
  return `
      <h3>${icon('dashboard')}Pages</h3>
      <ul>
        <li><b>All diseases</b> share by disease group, a surveillance calendar (seasonality), a surveillance table of every disease in the selected area (diseases above the median first, with a 16-week trend), and a disease × week heat map (red = above median). Click a disease name for details.</li>
        <li><b>Disease situation</b> cumulative cases, the last 4 weeks against the median, comparison with the previous year, deaths, the endemic channel chart (weekly/cumulative), map, area table, areas to watch, the age-sex pyramid, epidemiological characteristics (person, time, place) and the subdistrict/village report.</li>
        <li><b>Compare trends</b> three panels, each with its own disease and area — compare diseases, or areas for the same disease.</li>
        <li><b>Compare maps</b> three disease maps side by side at province or district level, with an optional shared colour scale.</li>
        <li><b>Distribution map &amp; table</b> area × week table; a black dot marks weeks above the ${D.nh}-year median for the same week.</li>
        <li><b>Daily / weekly</b> daily cases (7-day average) or weekly cases · per-disease daily/weekly table · weekly comparison by area · cases by province and disease.</li>
        <li><b>Subdistrict / village report</b> at the bottom of the Disease situation page, shown when a province is selected.</li>
      </ul>
      <h3>${icon('filter')}Using filters</h3>
      <ul>
        <li>The filters at the top apply to every chart on the page and are kept when you change pages.</li>
        <li><b>Disease</b> select several diseases and they are summed (e.g. dengue fever + DHF + DSS).</li>
        <li><b>Click the map or an area name in a table</b> to filter to that area; click again to clear.</li>
        <li>${icon('share')} copies a link to the current filtered view to share with others.</li>
        <li>Each chart has ${icon('image')} save image and ${icon('sheet')} download table (opens in Excel).</li>
        <li><b>Map colour scale</b> ${icon('layers')} on a map: automatic (data-driven) or custom (lower bound, upper bound and 3–6 classes), remembered per measure, applied to all maps and included in shared links · grey = 0, no reports.</li>
        <li>${icon('globe')} switches the language between English and Thai.</li>
      </ul>
      <h3>${icon('info')}Definitions and cautions</h3>
      <ul>
        <li><b>Morbidity / mortality rate</b> per 100,000 population, using mid-year district population (age filters use that age group's population).</li>
        <li><b>Case fatality rate</b> = deaths ÷ cases × 100.</li>
        <li><b>${D.nh}-year median</b> = middle value of cases in the same week of ${y0}–${y1} · status "above" when the last 4 complete weeks are ≥ 1.2 × the median (and at least 5 cases).</li>
        <li><b>Endemic channel</b> dark band = quartiles 1–3 of ${D.nh} years, light band = minimum–maximum. The selected year staying above the dark band for several weeks = higher than usual; investigate.</li>
        <li><b>Cumulative mode</b> compares cumulative cases since the start of the year with the median of cumulative cases over ${D.nh} years — useful to see whether the whole year is high or low.</li>
        ${m.lag_weeks ? `<li><b>Last ${m.lag_weeks} weeks</b> (yellow band) are not fully reported yet; numbers will rise, so they are not compared.</li>` : ''}
        <li><b>Year</b> selector (top right) shows past years on every page. The median uses the ${D.nh} years before the selected year · subdistrict/village data are available for the latest years only · rates use that year's mid-year population (the latest available if not yet published).</li>
        <li>Reporting coverage grows every year, so the median of some diseases is too low — read it together with yearly totals.</li>
        <li>When filtering by age/nationality/patient type together with an area, the previous-year line and median are not available (history is not broken down to that level).</li>
      </ul>
      <h3>${icon('calendar')}Data</h3>
      <p>Last updated ${m.generated} · to week ${m.week_max} of ${yr(m.year)} · years are shown in the Gregorian calendar (Thai Buddhist year − 543).</p>
    `;
}
