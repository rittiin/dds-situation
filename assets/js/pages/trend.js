// หน้า 2: เปรียบเทียบกราฟเส้น 3 แผง (แต่ละแผงเลือกโรคและพื้นที่เอง)
import { h, icon, fmt, fmtRate, rate } from '../util.js';
import { D, loadDiseases, compile, aggregate, medianSeries, compareMedian, dzName } from '../data.js';
import * as st from '../state.js';
import { weeklyChart } from '../charts.js';
import { diseasePicker, areaSelects, areaLabel, seg, filterBar as fb } from '../ui.js';
import { card, pngBtn, csvBtn, statusBadge, ratioText, scopeText, busy, errorBox, setHead, limitsBox } from './common.js';

let panels = [];
let token = 0;

export const filter = { week: true, dt: true };

export function filterBar(s) {
  fb({
    ...filter,
    extra: [h('div', { class: 'fb-field' },
      h('span', { class: 'fb-label', html: `${icon('lines')}เส้นย้อนหลัง` }),
      seg([[false, 'ปีก่อน'], [true, `${D.nh + 1} ปี`]], s.six, (v) => st.set({ six: v }), 'เส้นย้อนหลัง')),
      h('div', { class: 'fb-field' },
      h('span', { class: 'fb-label', html: `${icon('sigma')}รูปแบบ` }),
      seg([[false, 'รายสัปดาห์'], [true, 'สะสม']], s.cum, (v) => st.set({ cum: v }), 'รูปแบบกราฟ'))],
    onReset: () => st.reset(['trend', 'w', 'age', 'pt', 'nat', 'border', 'dt', 'six', 'cum']),
  });
}

export function mount(main) {
  const m = D.meta;
  panels = [0, 1, 2].map((i) => {
    const p = { i };
    p.title = h('div', { class: 'panel-title' });
    p.ctl = h('div', { class: 'panel-ctl' });
    p.stats = h('div', { class: 'stat-row' });
    p.status = h('div');
    p.canvas = h('canvas', { 'aria-label': `กราฟแผงที่ ${i + 1}` });
    p.legend = h('div', { class: 'legend' });
    p.note = h('div', { class: 'note' });
    p.card = card({
      title: `แผงที่ ${i + 1}`, ic: 'lines', cls: 's12',
      info: i === 0 ? `ใช้เทียบ <b>3 โรค</b> ในพื้นที่เดียวกัน หรือ <b>โรคเดียวกันใน 3 พื้นที่</b> (เลือกพื้นที่ต่างกันในแต่ละแผง)
        <ul><li>เส้นน้ำเงิน = ปีที่เลือก · ส้ม = ปีที่แล้ว · เส้นประ = ค่ามัธยฐาน ${D.nh} ปี · แถบเข้ม = ควอไทล์ 1–3 · แถบจาง = ต่ำสุด–สูงสุด</li>
        <li>แกนตั้งของแต่ละแผงแยกกัน ดูรูปแบบ (ขึ้น-ลง เทียบช่วงปกติ) ไม่ใช่เทียบความสูงของเส้นข้ามแผง</li>
        <li><b>เทียบมัธยฐาน</b> ใช้ 4 สัปดาห์ล่าสุดที่รายงานครบ ≥ 1.2 เท่า = สูงกว่า</li></ul>` : undefined,
      acts: [
        pngBtn(() => p.canvas, () => [`${dzName(st.get().trend[i].dz)} · ${areaLabel(st.get().trend[i])}`, scopeText(st.get(), st.get().trend[i])]),
        csvBtn(`กราฟเส้น-แผง${i + 1}`, () => csv(p)),
      ],
      body: h('div', { class: 'panel' },
        h('div', { class: 'panel-side' }, p.ctl, h('div', null, p.stats, p.status)),
        h('div', { style: { display: 'flex', flexDirection: 'column', minWidth: 0 } }, p.title, p.legend, h('div', { class: 'chart-box' }, p.canvas), p.note)),
    });
    return p;
  });
  setHead({ crumb: 'เปรียบเทียบแนวโน้ม', crumbIc: 'lines', title: 'เปรียบเทียบแนวโน้ม 3 แผง',
    sub: `ผู้ป่วยรายสัปดาห์ปี ${m.year} เทียบปี ${m.years[4]} และช่องทางระดับประจำถิ่น ${D.nh} ปี · แต่ละแผงเลือกโรคและพื้นที่ได้อิสระ ใช้เทียบโรค หรือเทียบพื้นที่ก็ได้` });
  main.replaceChildren(h('div', { class: 'grid' }, panels.map((p) => p.card)), limitsBox());
}

function setPanel(i, patch) {
  const tr = st.get().trend.map((t, j) => (j === i ? { ...t, ...patch } : t));
  st.set({ trend: tr });
}

export async function update(s) {
  const my = ++token;
  const m = D.meta;
  await Promise.all(panels.map(async (p) => {
    const t = s.trend[p.i];
    // ตัวเลือกของแผง
    const btn = h('button', { class: 'fb-btn' }, h('span', { class: 'val' }, dzName(t.dz)), h('span', { html: icon('chev') }));
    btn.addEventListener('click', () => diseasePicker(btn, { multi: false, selected: [t.dz], onApply: ([k]) => setPanel(p.i, { dz: k }) }));
    const area = areaSelects(t, (patch) => setPanel(p.i, patch));
    area.classList.remove('fb-area');
    area.style.flexDirection = 'column';
    area.style.padding = '0';
    [...area.children].forEach((c) => { c.style.cssText = 'display:flex;flex-direction:column;gap:1px;padding:6px 12px 7px;border-top:1px solid var(--line)'; });
    area.firstChild.style.borderTop = '0';
    p.ctl.replaceChildren(
      h('div', { class: 'fb-field' }, h('span', { class: 'fb-label', html: `${icon('virus')}โรค` }), btn),
      area);
    busy(p.card, true);
    let sets;
    try {
      sets = await loadDiseases(s.dt, [t.dz]);
    } catch (e) {
      busy(p.card, false);
      p.note.replaceChildren(errorBox(e));
      return;
    }
    if (my !== token) return;
    busy(p.card, false);
    const cf = compile({ ...s, zone: t.zone, prov: t.prov, amp: t.amp });
    const r = aggregate(sets, cf);
    const ms = medianSeries(r.hist);
    const cmp = compareMedian(r.weekly, ms);
    p.last = { r, ms, t };
    p.title.innerHTML = `<span class="panel-num">${p.i + 1}</span>${dzName(t.dz)} · ${areaLabel(t)} <span class="en">${dzName(t.dz, 'en')}</span>`;
    p.stats.replaceChildren(
      h('div', { class: 'stat' }, h('div', { class: 't', html: `${icon('users')}ผู้ป่วย` }), h('div', { class: 'v num' }, fmt(r.total))),
      h('div', { class: 'stat' }, h('div', { class: 't', html: `${icon('activity')}อัตราป่วยต่อแสน` }), h('div', { class: 'v num' }, fmtRate(rate(r.total, cf.popAll)))),
      h('div', { class: 'stat dark' }, h('div', { class: 't', html: `${icon('pulse')}ผู้เสียชีวิต` }), h('div', { class: 'v num' }, fmt(r.deaths))),
      h('div', { class: 'stat' }, h('div', { class: 't', html: `${icon('median')}เทียบมัธยฐาน` }), h('div', { class: 'v num' }, cmp ? ratioText(cmp.ratio) : '–')));
    p.status.innerHTML = cmp ? `<div style="margin-top:8px">${statusBadge(cmp)}<div class="note" style="margin-top:4px">4 สัปดาห์ล่าสุดที่รายงานครบ (สัปดาห์ ${cmp.start}–${cmp.end})</div></div>` : '';
    p.legend.innerHTML = [
      `<span style="color:var(--series-this)"><i></i>ปี ${m.year}</span>`,
      r.hist ? `<span style="color:var(--series-last)"><i></i>ปี ${m.years[4]}</span><span><i class="dash"></i>ค่ามัธยฐาน ${D.nh} ปี</span><span><i class="iqr"></i>ควอไทล์ 1–3</span><span><i class="rng"></i>ต่ำสุด–สูงสุด</span>` : '',
      s.six && r.hist ? `<span style="color:var(--series-old)"><i></i>ปี ${m.hist_years[0]}–${m.years[3]}</span>` : '',
    ].join('');
    weeklyChart(p.canvas, { weekly: r.weekly, hist: r.hist, years: m.years, weekMax: m.week_max, lag: m.lag_weeks, range: s.w, six: s.six, cum: s.cum });
    p.note.className = 'chart-note';
    p.note.innerHTML = `${icon('alert')}<span>${m.lag_weeks ? `${m.lag_weeks} สัปดาห์ล่าสุดรายงานยังไม่ครบ` : `ข้อมูลทั้งปี ${m.year}`}${r.hist ? '' : ' · ไม่มีเส้นย้อนหลังเมื่อกรองอายุ/สัญชาติ/แผนการรักษา ร่วมกับพื้นที่'}${r.total && r.total < 20 ? ' · ผู้ป่วยน้อย เส้นแกว่งมาก ตีความด้วยความระวัง' : ''}</span>`;
  }));
}

function csv(p) {
  const { r, ms } = p.last, m = D.meta;
  const header = ['สัปดาห์', `ปี ${m.year}`, ...m.years.slice(0, 5).reverse().map((y) => `ปี ${y}`), `ค่ามัธยฐาน ${D.nh} ปี`];
  const rows = [];
  for (let w = 1; w <= 53; w++) rows.push([w, w <= m.week_max ? r.weekly[w] : '', ...(r.hist ? r.hist.map((y) => y[w]) : ['', '', '', '', '']), ms ? ms.med[w] : '']);
  return [header, rows];
}
