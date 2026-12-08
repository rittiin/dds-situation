// หน้า 3: เปรียบเทียบแผนที่ 3 โรค
import { h, icon, fmt, fmt2, fmtRate, rate, ttRow, scaleFor, compact } from '../util.js';
import { D, loadDiseases, compile, aggregate, sumIdx, dzName } from '../data.js';
import * as st from '../state.js';
import { drawMap } from '../map.js';
import { diseasePicker, seg, filterBar as fb, scaleButton } from '../ui.js';
import { card, pngBtn, csvBtn, scopeText, busy, errorBox, measureName, setHead, limitsBox } from './common.js';

let cols = [];
let lastVals = [];
let token = 0;

export const filter = { area: true, week: true, dt: true };

export function filterBar(s) {
  fb({
    ...filter,
    extra: [
      h('div', { class: 'fb-field' }, h('span', { class: 'fb-label', html: `${icon('layers')}แสดงค่า` }),
        seg([['r', 'อัตราป่วย'], ['c', 'ผู้ป่วย'], ['m', 'อัตราตาย'], ['d', 'ผู้เสียชีวิต']], s.measure, (v) => st.set({ measure: v }), 'ค่าที่แสดง')),
      h('div', { class: 'fb-field' }, h('span', { class: 'fb-label', html: `${icon('maps')}ระดับแผนที่` }),
        seg([['prov', 'จังหวัด'], ['amp', 'อำเภอ']], s.cmpLevel, (v) => st.set({ cmpLevel: v }), 'ระดับแผนที่')),
      h('div', { class: 'fb-field' }, h('span', { class: 'fb-label', html: `${icon('grid')}สเกลสี` }),
        s.mapScale[s.measure]
          ? h('div', { style: { fontWeight: 600, fontSize: '14px', minHeight: '26px', display: 'flex', alignItems: 'center' } }, 'กำหนดเอง (ใช้ร่วมกัน)')
          : seg([['own', 'แยกแต่ละโรค'], ['shared', 'ใช้ร่วมกัน']], s.cmpScale, (v) => st.set({ cmpScale: v }), 'สเกลสี')),
      h('div', { class: 'fb-field', style: { justifyContent: 'center' } }, scaleButton(s.measure, () => lastVals)),
    ],
    onReset: () => st.reset(['cmp', 'zone', 'prov', 'amp', 'w', 'age', 'pt', 'nat', 'border', 'dt', 'measure', 'cmpLevel', 'cmpScale']),
  });
}

export function mount(main) {
  cols = [0, 1, 2].map((i) => {
    const c = { i };
    c.picker = h('div');
    c.stats = h('div', { class: 'stat-row' });
    c.map = h('div', { class: 'map-wrap' });
    c.card = card({
      title: `แผนที่ ${i + 1}`, ic: 'maps', cls: 'map-col',
      info: i === 0 ? `<ul><li>สีแต่ละแผนที่แบ่งช่วงตามข้อมูลของโรคนั้น (<b>แยกแต่ละโรค</b>) ใช้ดูว่าโรคไหนกระจุกที่ไหน</li>
        <li>เลือก <b>ใช้ร่วมกัน</b> เพื่อเทียบระดับความรุนแรงข้ามโรคด้วยสเกลเดียวกัน</li>
        <li>ค่าเริ่มต้นเป็นอัตราต่อแสน เพื่อไม่ให้จังหวัดประชากรมากดูเข้มเกินจริง</li></ul>` : undefined,
      acts: [
        pngBtn(() => c.map.querySelector('svg'), () => [`${dzName(st.get().cmp[i])} · ${measureName[st.get().measure]}`, scopeText(st.get())]),
        csvBtn(`แผนที่-${i + 1}`, () => csv(c)),
      ],
      body: [c.picker, c.stats, c.map],
    });
    return c;
  });
  main.replaceChildren(h('div', { class: 'map-cols' }, cols.map((c) => c.card)), limitsBox());
}

export async function update(s) {
  const my = ++token;
  const A = D.meta.areas;
  setHead({ crumb: 'เปรียบเทียบแผนที่', crumbIc: 'maps', title: 'เปรียบเทียบการกระจายเชิงพื้นที่ 3 โรค', sub: `${measureName[s.measure]} · ${scopeText(s)} · คลิกพื้นที่บนแผนที่เพื่อกรอง` });
  cols.forEach((c) => busy(c.card, true));
  let all;
  try {
    all = await Promise.all(s.cmp.map((k) => loadDiseases(s.dt, [k])));
  } catch (e) {
    cols.forEach((c) => busy(c.card, false));
    cols[0].stats.replaceChildren(errorBox(e));
    return;
  }
  if (my !== token) return;
  const cf = compile(s);
  const level = s.cmpLevel;
  const unitsList = level === 'prov'
    ? A.prov.map((p, pi) => (p.x ? null : { code: p.c, name: p.n, idx: D.provAmps[pi] })).filter(Boolean)
    : A.amp.map((a, i) => (a.x ? null : { code: a.c, name: `อ.${a.n} จ.${A.prov[D.ampProv[i]].n}`, idx: [i] })).filter(Boolean);
  const results = all.map((sets) => {
    const r = aggregate(sets, cf);
    const vals = new Map(), info = new Map();
    for (const u of unitsList) {
      const c = sumIdx(r.byArea, u.idx), d = sumIdx(r.byAreaD, u.idx), p = sumIdx(cf.pop, u.idx);
      vals.set(u.code, s.measure === 'c' ? c : s.measure === 'd' ? d : s.measure === 'm' ? rate(d, p) : rate(c, p));
      info.set(u.code, { name: u.name, c, d, p });
    }
    return { r, vals, info };
  });
  lastVals = results.flatMap((x) => [...x.vals.values()]);
  const custom = s.mapScale[s.measure];
  // กำหนดเองหรือ "ใช้ร่วมกัน" = สเกลเดียวทั้ง 3 แผนที่
  const shared = custom || s.cmpScale === 'shared' ? scaleFor(lastVals, custom) : null;
  // พื้นที่ในตัวกรอง: เน้นและขยายไปที่พื้นที่นั้น
  let sel = new Set();
  if (cf.area) unitsList.forEach((u) => { if (u.idx.some((i) => cf.area[i])) sel.add(u.code); });
  const focus = s.zone !== '' || s.prov ? sel : null;
  cols.forEach((c, i) => {
    busy(c.card, false);
    const { r, vals, info } = results[i];
    c.last = { info, level };
    const k = s.cmp[i];
    const btn = h('button', { class: 'fb-btn' }, h('span', { class: 'val' }, dzName(k)), h('span', { html: icon('chev') }));
    btn.addEventListener('click', () => diseasePicker(btn, { multi: false, selected: [k], onApply: ([v]) => { const x = [...st.get().cmp]; x[i] = v; st.set({ cmp: x }); } }));
    c.picker.replaceChildren(
      h('div', { class: 'panel-title' }, h('span', { class: 'panel-num' }, String(i + 1)), dzName(k), h('span', { class: 'en' }, dzName(k, 'en'))),
      h('div', { class: 'fb-field', style: { marginBottom: '10px', boxShadow: 'none' } }, h('span', { class: 'fb-label', html: `${icon('virus')}โรค` }), btn));
    c.stats.replaceChildren(
      h('div', { class: 'stat' }, h('div', { class: 't', html: `${icon('users')}ผู้ป่วย` }), h('div', { class: 'v num' }, fmt(r.total))),
      h('div', { class: 'stat' }, h('div', { class: 't', html: `${icon('activity')}อัตราป่วยต่อแสน` }), h('div', { class: 'v num' }, fmtRate(rate(r.total, cf.popAll)))),
      h('div', { class: 'stat dark' }, h('div', { class: 't', html: `${icon('pulse')}ผู้เสียชีวิต` }), h('div', { class: 'v num' }, fmt(r.deaths))),
      h('div', { class: 'stat dark' }, h('div', { class: 't', html: `${icon('pulse')}อัตราตายต่อแสน` }), h('div', { class: 'v num' }, fmt2(rate(r.deaths, cf.popAll) ?? NaN))));
    drawMap(c.map, {
      level, values: vals, scale: shared || undefined, sel, focus, dimOthers: true,
      integer: s.measure === 'c' || s.measure === 'd',
      fmt: s.measure === 'r' || s.measure === 'm' ? fmtRate : compact, legend: s.measure === 'r' || s.measure === 'm' ? 'ต่อแสน' : '',
      tip: (code) => {
        const x = info.get(code);
        if (!x) return code;
        return `<div class="tt-t">${x.name}</div>${ttRow('ผู้ป่วย', fmt(x.c))}${ttRow('อัตราป่วย', fmtRate(rate(x.c, x.p)))}${ttRow('ผู้เสียชีวิต', fmt(x.d))}`;
      },
      onClick: (code) => {
        const s = st.get();
        if (level === 'prov') st.set(s.prov === code ? { prov: '', amp: '' } : { prov: code, amp: '', zone: String(A.prov[D.provByCode.get(code)].z) });
        else {
          const p = A.amp[D.ampByCode.get(code)].p;
          st.set(s.amp === code ? { amp: '' } : { prov: p, amp: code, zone: String(A.prov[D.provByCode.get(p)].z) });
        }
      },
    });
  });
}

function csv(c) {
  const { info, level } = c.last;
  const header = [level === 'prov' ? 'รหัสจังหวัด' : 'รหัสอำเภอ', 'พื้นที่', 'ผู้ป่วย', 'อัตราป่วยต่อแสน', 'ผู้เสียชีวิต', 'อัตราตายต่อแสน'];
  const rows = [...info.entries()].map(([code, x]) => [code, x.name, x.c, rate(x.c, x.p)?.toFixed(3) ?? '', x.d, rate(x.d, x.p)?.toFixed(3) ?? '']);
  return [header, rows];
}
