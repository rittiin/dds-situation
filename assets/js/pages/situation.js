// หน้า 1: รายงานสถานการณ์โรค
import { h, icon, fmt, fmt1, fmt2, fmtRate, rate, pct, ttRow, median, compact, sparkline, weekLabel, weekSpan, toast, css } from '../util.js';
import { D, loadDiseases, compile, aggregate, medianSeries, compareMedian, completeWeek, units, sumIdx, dzName, loadProfile, areaKey, popSexAge } from '../data.js';
import * as st from '../state.js';
import { weeklyChart, barChart, pyramidChart, donutChart } from '../charts.js';
import * as tambon from './tambon.js';
import { tr, EN } from '../i18n.js';
import { drawMap } from '../map.js';
import { seg, areaLabel, scaleButton } from '../ui.js';
import { card, kpi, pngBtn, csvBtn, actBtn, statusBadge, deltaHTML, ratioText, scopeText, dzTitle, dzThai, busy, errorBox, setHead, chartNote, setNote, limitsBox } from './common.js';

let el = {};
let token = 0;
let mapLevel = 'prov';
let ageMeasure = 'c';
let sort = { key: 'c', dir: -1 };
let openZones = new Set();
let last = null;

export const filter = { dz: true, area: true, week: true, dt: true };

const INFO = () => ({        // ฟังก์ชัน: ข้อความขึ้นกับปีที่เลือก (จำนวนปีของค่ามัธยฐาน)
  curve: `<b>เส้นน้ำเงิน</b> = ผู้ป่วยรายสัปดาห์ปีที่เลือก · <b>เส้นส้ม</b> = ปีที่แล้ว · <b>เส้นประ</b> = ค่ามัธยฐาน ${D.nh} ปีของสัปดาห์เดียวกัน
    <ul><li><b>แถบเข้ม</b> = ช่วงควอไทล์ที่ 1–3 (ครึ่งหนึ่งของ ${D.nh} ปีอยู่ในช่วงนี้) · <b>แถบจาง</b> = ต่ำสุด–สูงสุดของ ${D.nh} ปี</li>
    <li>เส้นปีที่เลือกอยู่<b>เหนือแถบเข้มติดต่อกันตั้งแต่ 2 สัปดาห์</b> = สูงกว่าระดับปกติ ควรตรวจสอบการระบาด · อยู่เหนือแถบจาง = สูงกว่าทุกปีที่ผ่านมา</li>
    <li>ช่วงแรเงาสีเหลือง = รายงานยังเข้าไม่ครบ เส้นที่ลดลงตรงนั้นอาจไม่ใช่การลดลงจริง</li>
    <li>โหมด <b>สะสม</b> ใช้ดูว่าทั้งปีสูงหรือต่ำกว่าปกติ · ปุ่ม <b>${D.nh + 1} ปี</b> แสดงทุกปีย้อนหลัง</li></ul>`,
  map: `สีเข้ม = ค่าสูง แบ่ง 6 ช่วงตามลำดับของพื้นที่ (ควอนไทล์) จึงเห็นความต่างได้แม้ข้อมูลเบ้
    <ul><li>ค่าเริ่มต้นเป็น <b>อัตราป่วยต่อแสน</b> เพื่อเทียบพื้นที่ที่ประชากรต่างกันได้ จำนวนรายมักสูงตามขนาดประชากร</li>
    <li>คลิกจังหวัดเพื่อกรองและดูรายอำเภอ คลิกซ้ำเพื่อยกเลิก</li></ul>`,
  table: `<ul><li><b>อัตราป่วย</b> = ผู้ป่วย ÷ ประชากร × 100,000 · <b>อัตราตาย</b> = ผู้เสียชีวิต ÷ ประชากร × 100,000</li>
    <li><b>อัตราป่วยตาย</b> = ผู้เสียชีวิต ÷ ผู้ป่วย × 100 บอกความรุนแรงของโรค</li>
    <li><b>เทียบปีก่อน</b> = เทียบจำนวนผู้ป่วยช่วงสัปดาห์เดียวกันของปีที่แล้ว แดง = เพิ่มขึ้น เขียว = ลดลง</li></ul>`,
  age: `<ul><li><b>จำนวน</b> บอกว่าผู้ป่วยส่วนใหญ่อยู่กลุ่มไหน (ใช้วางแผนบริการ)</li>
    <li><b>อัตราต่อแสน</b> บอกว่ากลุ่มไหนเสี่ยงจริง เพราะหารด้วยประชากรของกลุ่มอายุนั้นแล้ว (ใช้กำหนดกลุ่มเป้าหมาย)</li>
    <li>คลิกแท่งเพื่อกรองกลุ่มอายุ ทั้งหน้าจะเปลี่ยนตาม</li></ul>`,
  hot: `จังหวัดที่ผู้ป่วยใน 4 สัปดาห์ล่าสุดที่รายงานครบ <b>≥ 5 ราย</b> และ <b>≥ 1.2 เท่า</b> ของค่ามัธยฐาน ${D.nh} ปีของช่วงเดียวกัน
    <ul><li>ใช้คัดกรองพื้นที่ที่ควรติดตาม ไม่ใช่การยืนยันการระบาด ควรดูกราฟของจังหวัดนั้นประกอบ</li>
    <li>จังหวัดที่ระบบรายงานเพิ่งครอบคลุมมากขึ้น อาจขึ้นรายการทั้งที่ไม่ได้ระบาดจริง</li></ul>`,
  pyr: `<ul><li>ซ้าย = <b>ชาย</b> (ม่วง) · ขวา = <b>หญิง</b> (อำพัน) · แต่ละแถวคือกลุ่มอายุ</li>
    <li><b>อัตราต่อแสน</b> หารด้วยประชากรเพศและอายุเดียวกัน จึงเทียบความเสี่ยงระหว่างเพศ/วัยได้ตรงกว่าจำนวนราย</li>
    <li>ข้อมูลมาจากรายงานรายผู้ป่วยของปีที่เลือกทั้งปี ในระดับประเทศ/เขต/จังหวัดที่เลือก (ไม่ขึ้นกับช่วงสัปดาห์และตัวกรองอายุ/สัญชาติ)</li></ul>`,
  access: `<ul><li><b>เพศ</b>: อัตราส่วนชาย : หญิง = 1 : จำนวนผู้ป่วยหญิงต่อผู้ป่วยชาย 1 คน · <b>แผนการรักษา</b>: สัดส่วนผู้ป่วยใน (IPD) สูง อาจบ่งชี้ความรุนแรง</li>
    <li><b>ระยะเวลาเริ่มป่วย → เข้ารับการรักษา</b> บอกการเข้าถึงบริการ · <b>เริ่มป่วย → รายงาน</b> บอกความทันเวลาของการเฝ้าระวัง (เป้าหมายทั่วไปภายใน 7 วัน)</li>
    <li><b>ประเภทสถานพยาบาล</b> แสดง 5 อันดับแรก กดดูทั้งหมดได้ · คลิกกราฟเพื่อกรอง (สัญชาติ แผนการรักษา พื้นที่)</li></ul>`,
  demo: `สัดส่วน<b>ผู้ป่วยใน (IPD)</b> ที่สูงขึ้นอาจบ่งชี้ว่าโรครุนแรงขึ้นหรือมีผู้ป่วยกลุ่มเสี่ยงมากขึ้น · สัดส่วนต่างชาติสูงในพื้นที่ชายแดน ควรพิจารณาการควบคุมโรคข้ามแดน`,
});

export function mount(main) {
  el = {};
  el.kpis = h('div', { class: 'kpis five' });
  el.summary = h('ul');
  el.curve = h('canvas', { 'aria-label': 'กราฟผู้ป่วยรายสัปดาห์' });
  el.curveCtl = h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } });
  el.curveLegend = h('div', { class: 'legend' });
  el.curveNote = chartNote();
  el.map = h('div', { class: 'map-wrap' });
  el.mapCtl = h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '6px' } });
  el.mapNote = chartNote();
  el.tbl = h('div', { class: 'tbl-wrap' });
  el.tblHint = h('span', { class: 'hint', style: { width: 'auto', margin: 0, padding: 0 } });
  el.pyr = h('canvas', { 'aria-label': 'พีระมิดผู้ป่วยตามอายุและเพศ' });
  el.pyrCtl = h('div');
  el.pyrLegend = h('div', { class: 'legend pyr-legend' });
  el.pyrNote = chartNote();
  el.access = h('div');
  el.hot = h('div');
  el.tambon = h('div');

  const title = () => [`${curveMeasure === 'd' ? 'ผู้เสียชีวิต' : 'ผู้ป่วย'}รายสัปดาห์ ${dzTitle(st.get().dz)}`, scopeText(st.get())];
  main.replaceChildren(
    el.kpis,
    h('div', { class: 'grid' },
      card({
        title: 'สรุปสถานการณ์', ic: 'sparkle', cls: 's12 summary', hint: 'สรุปอัตโนมัติจากตัวกรองที่เลือก คัดลอกไปใช้ในรายงานได้',
        acts: [h('button', { class: 'info-btn', html: `${icon('copy')}คัดลอกข้อความ`, onclick: () => {
          const txt = [...el.summary.querySelectorAll('li')].map((li) => '• ' + li.textContent).join('\n');
          navigator.clipboard?.writeText(`${document.querySelector('#page-top h1').textContent}\n${document.querySelector('#page-top .sub').textContent}\n${txt}`).then(() => toast('คัดลอกสรุปสถานการณ์แล้ว'));
        } })],
        body: [el.summary],
      })),
    h('div', { class: 'grid' },
      card({
        title: `จำนวนผู้ป่วยรายสัปดาห์ เทียบปีก่อนและค่ามัธยฐาน ${D.nh} ปี`, ic: 'lines', cls: 's8 m-s12', info: INFO().curve,
        acts: [el.curveCtl, pngBtn(() => el.curve, title), csvBtn('ผู้ป่วยรายสัปดาห์', () => curveCSV())],
        body: [el.curveLegend, h('div', { class: 'chart-box tall' }, el.curve), el.curveNote],
      }),
      card({
        title: 'แผนที่', ic: 'maps', cls: 's4 m-s12', info: INFO().map,
        acts: [pngBtn(() => el.map.querySelector('svg'), () => [`แผนที่ ${dzTitle(st.get().dz)}`, scopeText(st.get())])],
        body: [el.mapCtl, el.map, el.mapNote],
      })),
    h('div', { class: 'grid' },
      card({
        title: 'ผู้ป่วยรายพื้นที่', ic: 'grid', cls: 's8 m-s12', info: INFO().table,
        acts: [el.tblHint, csvBtn('ผู้ป่วยรายพื้นที่', () => tableCSV())],
        body: [el.tbl, h('div', { class: 'note', html: `${icon('info')}คลิกชื่อเขตเพื่อดูรายจังหวัด · คลิกชื่อจังหวัด/อำเภอเพื่อกรองพื้นที่ · คลิกหัวตารางเพื่อเรียงลำดับ` })],
      }),
      card({
        title: D.meta.profile ? 'การกระจายตามกลุ่มอายุและเพศ' : 'การกระจายตามกลุ่มอายุ', ic: 'users', cls: 's4 m-s12', info: INFO().pyr,
        acts: [el.pyrCtl, pngBtn(() => el.pyr, () => [`พีระมิดผู้ป่วย ${dzTitle(st.get().dz)}`, scopeText(st.get())])],
        body: [el.pyrLegend, h('div', { class: 'chart-box tall' }, el.pyr), el.pyrNote],
      })),
    h('div', { class: 'grid' },
      card({ title: 'ลักษณะทางระบาดวิทยา', ic: 'bed', cls: 's12', info: INFO().access, body: [el.access] })),
    h('div', { class: 'grid' },
      card({ title: 'จังหวัดที่ผู้ป่วยสูงกว่าค่ามัธยฐาน', ic: 'alert', cls: 's12', info: INFO().hot, body: [el.hot] })),
    ...(D.meta.tambon ? [
      h('div', { class: 'section-head' }, h('h2', { html: `${icon('home')}รายงานระดับตำบล/หมู่บ้าน` }), h('span', { class: 'sub' }, 'เลือกจังหวัดในตัวกรองด้านบน หรือคลิกจังหวัดบนแผนที่')),
      el.tambon,
    ] : []),
    limitsBox(['เมื่อกรองอายุ/สัญชาติ/แผนการรักษา ร่วมกับพื้นที่ จะไม่มีเส้นปีก่อนและค่ามัธยฐาน เพราะข้อมูลย้อนหลังไม่ได้แยกละเอียดระดับนั้น',
      (D.meta.profile || D.meta.tambon) && 'พีระมิดอายุ-เพศ ลักษณะผู้ป่วย และรายตำบล นับจากรายงานรายผู้ป่วยที่ยืนยันแล้ว ยอดอาจต่างจากยอดรายสัปดาห์เล็กน้อย']));
  if (D.meta.tambon) tambon.mountPanel(el.tambon);
}

export async function update(s) {
  const my = ++token;
  busy(el.kpis.parentElement, true);
  let sets;
  try {
    sets = await loadDiseases(s.dt, s.dz);
  } catch (e) {
    busy(el.kpis.parentElement, false);
    el.kpis.replaceChildren(errorBox(e));
    return;
  }
  if (my !== token) return;
  busy(el.kpis.parentElement, false);
  const m = D.meta;
  const cf = compile(s);
  const r = aggregate(sets, cf, { areaWeek: true });
  const ms = medianSeries(r.hist);
  last = { s, cf, r, ms };

  setHead({
    title: `${tr('รายงานสถานการณ์โรค', 'Disease situation:')} <span class="dzname">${dzThai(s.dz)}</span>`,
    sub: EN ? scopeText(s) : `${dzTitle(s.dz)} · ${scopeText(s)}`,
    dz: s.dz,
  });

  // ตัวเลขสำคัญ (5 ช่องแบบเดิม)
  const pop = cf.popAll;
  let prevSame = null;
  if (r.hist) { prevSame = 0; for (let w = s.w[0]; w <= s.w[1]; w++) prevSame += r.hist[0][w]; }
  const cmp = compareMedian(r.weekly, ms);
  const W = m.week_max, from = Math.max(1, W - 15);
  const seq = (arr) => Array.from({ length: W - from + 1 }, (_, i) => arr[from + i]);
  const spark = sparkline([
    ...(ms ? [{ data: seq(ms.med), color: 'var(--series-median)', dash: true, width: 1.2 }] : []),
    { data: seq(r.weekly), color: 'var(--series-this)', width: 2 },
  ], { cls: 'k-spark', w: 80, h: 30, band: ms ? { lo: seq(ms.q1), hi: seq(ms.q3) } : null });
  el.kpis.replaceChildren(
    kpi({ cls: 'k-hero', ic: 'users', title: 'ผู้ป่วย', value: fmt(r.total), unit: 'ราย', spark,
      sub: `อัตราป่วย <b>${fmtRate(rate(r.total, pop))}</b> ต่อแสน` }),
    kpi({ cls: 'k-death-hero', ic: 'pulse', title: 'ผู้เสียชีวิต', value: fmt(r.deaths), unit: 'ราย',
      sub: `อัตราตาย <b>${fmt2(rate(r.deaths, pop) ?? NaN)}</b> ต่อแสน` }),
    kpi({ cls: 'k-death', ic: 'percent', title: 'อัตราป่วยตาย', value: r.total ? fmt2(pct(r.deaths, r.total)) : '–', unit: '%',
      sub: 'ผู้เสียชีวิต ÷ ผู้ป่วย × 100' }),
    kpi({ ic: 'calendar', title: `เทียบช่วงเดียวกันปี ${m.years[4]}`,
      value: prevSame == null ? '–' : deltaHTML(r.total, prevSame),
      sub: prevSame == null ? 'ไม่มีข้อมูลย้อนหลังตามตัวกรองนี้' : `ปี ${m.years[4]} <b>${fmt(prevSame)}</b> ราย` }),
    kpi({ cls: cmp?.status === 'hi' ? 'k-alert' : cmp?.status === 'lo' ? 'k-ok' : '', ic: 'median', title: `เทียบค่ามัธยฐาน ${D.nh} ปี`,
      value: cmp ? ratioText(cmp.ratio) : '–',
      sub: cmp ? `${statusBadge(cmp, true)} <span>สัปดาห์ ${cmp.start}–${cmp.end}</span>` : 'ไม่มีข้อมูลย้อนหลังตามตัวกรองนี้' }),
  );

  // เส้นรายสัปดาห์ / สะสม
  // ผู้ป่วย / ผู้เสียชีวิต (ผู้เสียชีวิตมีเฉพาะปีที่เลือก จึงไม่มีเส้นปีก่อนและค่ามัธยฐาน)
  const deathMode = curveMeasure === 'd' && r.deaths > 0;
  // หัวการ์ดเปลี่ยนตามค่าที่แสดง
  const head = el.curve.closest('.card')?.querySelector('.card-head h2 span');
  if (head) head.textContent = deathMode
    ? `จำนวนผู้เสียชีวิต${s.cum ? 'สะสม' : 'รายสัปดาห์'} ปี ${m.year}`
    : `จำนวนผู้ป่วย${s.cum ? 'สะสม' : 'รายสัปดาห์'} เทียบปีก่อนและค่ามัธยฐาน ${D.nh} ปี`;
  const redraw = () => update(st.get());
  el.curveCtl.replaceChildren(
    seg([['c', 'ผู้ป่วย'], ['d', 'ผู้เสียชีวิต']], deathMode ? 'd' : 'c', (v) => { curveMeasure = v; redraw(); }, 'ค่าที่แสดงในกราฟ'),
    seg([[false, 'รายสัปดาห์'], [true, 'สะสม']], s.cum, (v) => st.set({ cum: v }), 'รูปแบบกราฟ'),
    r.hist && !deathMode ? seg([[false, 'ปีก่อน'], [true, `${D.nh + 1} ปี`]], s.six, (v) => st.set({ six: v }), 'เส้นย้อนหลัง') : '');
  if (deathMode) {
    el.curveLegend.innerHTML = [
      `<span style="color:var(--death, #c2410c)"><i></i>ผู้เสียชีวิต ปี ${m.year}</span>`,
      m.lag_weeks ? `<span><i class="inc"></i>${m.lag_weeks} สัปดาห์ล่าสุด รายงานยังไม่ครบ</span>` : '',
    ].join('');
    weeklyChart(el.curve, { weekly: r.weeklyD, hist: null, years: m.years, weekMax: m.week_max, lag: m.lag_weeks, range: s.w, cum: s.cum,
      yTitle: s.cum ? 'ผู้เสียชีวิตสะสม' : 'จำนวนผู้เสียชีวิต', color: '--death', label: 'ผู้เสียชีวิต' });
    setNote(el.curveNote, [`ผู้เสียชีวิต ${fmt(r.deaths)} ราย (สัปดาห์ ${s.w[0]}–${Math.min(s.w[1], m.week_max)})`,
      'ข้อมูลผู้เสียชีวิตมีเฉพาะปีที่เลือก จึงไม่มีเส้นปีก่อนและค่ามัธยฐาน', 'ผู้เสียชีวิตรายงานช้ากว่าผู้ป่วย สัปดาห์ล่าสุดอาจเพิ่มขึ้นอีก']);
  } else {
  el.curveLegend.innerHTML = [
    `<span style="color:var(--series-this)"><i></i>ปี ${m.year}</span>`,
    r.hist ? `<span style="color:var(--series-last)"><i></i>ปี ${m.years[4]}</span>` : '',
    s.six && r.hist ? `<span style="color:var(--series-old)"><i></i>ปี ${m.hist_years[0]}–${m.years[3]}</span>` : '',
    r.hist ? `<span><i class="dash"></i>ค่ามัธยฐาน ${D.nh} ปี (${m.hist_years[0]}–${m.years[4]})</span>` : '',
    r.hist ? `<span><i class="iqr"></i>ควอไทล์ 1–3</span><span><i class="rng"></i>ต่ำสุด–สูงสุด</span>` : '',
    m.lag_weeks ? `<span><i class="inc"></i>${m.lag_weeks} สัปดาห์ล่าสุด รายงานยังไม่ครบ</span>` : '',
  ].join('');
  weeklyChart(el.curve, { weekly: r.weekly, hist: r.hist, years: m.years, weekMax: m.week_max, lag: m.lag_weeks, range: s.w, six: s.six, cum: s.cum });
  setNote(el.curveNote, [
    !m.lag_weeks ? `ข้อมูลทั้งปี ${m.year} รายงานครบแล้ว` : `สัปดาห์ ${W - m.lag_weeks + 1}–${W} (${weekLabel(m.year, W - m.lag_weeks + 1).split(' – ')[0]} – ${weekLabel(m.year, W).split(' – ')[1]}) รายงานยังเข้าไม่ครบ`,
    r.hist ? '' : 'ไม่มีเส้นปีก่อนและค่ามัธยฐาน เพราะกรองอายุ/สัญชาติ/แผนการรักษาร่วมกับพื้นที่',
    s.cum ? 'โหมดสะสม: ค่ามัธยฐานคำนวณจากยอดสะสมของแต่ละปี' : '',
  ]);
  }

  // แต่ละส่วนวาดแยกกัน: ส่วนใดผิดพลาด ส่วนอื่นยังแสดงได้
  const safe = (target, fn) => { try { fn(); } catch (e) { console.error(e); target.replaceChildren(errorBox(e)); } };
  safe(el.map, () => drawMapCard(s, cf, r));
  safe(el.tbl, () => drawTable(s, cf, r));
  safe(el.hot, () => drawHot(s, cf, r));
  safe(el.summary, () => drawSummary(s, cf, r, ms));
  loadProfile(areaKey(s)).then((pf) => {
    if (my !== token) return;
    safe(el.pyrNote, () => drawPyramid(s, cf, r, pf));
    safe(el.access, () => drawEpi(s, cf, r, pf));
  });
  if (D.meta.tambon) Promise.resolve(tambon.updatePanel(s)).catch((e) => { console.error(e); el.tambon.replaceChildren(errorBox(e)); });
}

// ---------- แผนที่ ----------
function drawMapCard(s, cf, r) {
  const m = D.meta, A = m.areas;
  const measure = s.measure;
  el.mapCtl.replaceChildren(
    seg([['r', 'อัตราป่วย'], ['c', 'ผู้ป่วย'], ['m', 'อัตราตาย'], ['d', 'ผู้เสียชีวิต']], measure, (v) => st.set({ measure: v }), 'ค่าที่แสดงบนแผนที่'),
    s.prov ? '' : seg([['prov', 'จังหวัด'], ['amp', 'อำเภอ']], mapLevel, (v) => { mapLevel = v; drawMapCard(st.get(), last.cf, last.r); }, 'ระดับแผนที่'),
    scaleButton(measure, () => [...vals.values()]));
  const level = s.prov ? 'amp' : mapLevel;
  const val = (idx) => {
    const c = sumIdx(r.byArea, idx), d = sumIdx(r.byAreaD, idx), p = sumIdx(cf.pop, idx);
    return { c, d, p, v: measure === 'c' ? c : measure === 'd' ? d : measure === 'm' ? rate(d, p) : rate(c, p) };
  };
  const vals = new Map(), info = new Map();
  if (level === 'prov') {
    A.prov.forEach((p, pi) => { if (!p.x) { const x = val(D.provAmps[pi]); vals.set(p.c, x.v); info.set(p.c, [p.n, x]); } });
  } else {
    A.amp.forEach((a, i) => { if (!a.x && (!s.prov || a.p === s.prov)) { const x = val([i]); vals.set(a.c, x.v); info.set(a.c, [`อ.${a.n} จ.${A.prov[D.ampProv[i]].n}`, x]); } });
  }
  // จังหวัดที่อยู่ในตัวกรอง (เขต/ชายแดน) ถูกเน้น ที่เหลือจาง
  let sel = new Set();
  let focus = null;
  if (level === 'prov' && cf.area) {
    A.prov.forEach((p, pi) => { if (D.provAmps[pi].some((i) => cf.area[i])) sel.add(p.c); });
    if (s.zone !== '') focus = sel;
  }
  if (level === 'amp' && s.amp) sel = new Set([s.amp]);
  if (level === 'amp' && !s.prov && cf.area) A.amp.forEach((a, i) => { if (cf.area[i]) sel.add(a.c); });
  let unk = 0;
  A.amp.forEach((a, i) => { if (a.x && (!s.prov || a.p === s.prov)) unk += r.byArea[i]; });
  setNote(el.mapNote, [unk ? `ผู้ป่วยไม่ระบุ${s.prov ? 'อำเภอ' : 'พื้นที่'} ${fmt(unk)} ราย ไม่แสดงบนแผนที่` : '',
    measure === 'r' ? 'อัตราป่วยต่อแสนประชากร' : measure === 'm' ? 'อัตราตายต่อแสนประชากร' : '']);
  drawMap(el.map, {
    level, prov: s.prov || undefined, values: vals, sel, focus, dimOthers: level === 'prov' || !s.prov, custom: s.mapScale[measure],
    integer: measure === 'c' || measure === 'd',
    fmt: measure === 'r' || measure === 'm' ? fmtRate : compact, legend: measure === 'c' ? 'ผู้ป่วย' : measure === 'd' ? 'ผู้เสียชีวิต' : measure === 'm' ? 'อัตราตายต่อแสน' : 'อัตราต่อแสน',
    tip: (c) => {
      const [n, x] = info.get(c) || [c, { c: 0, d: 0, p: 0 }];
      return `<div class="tt-t">${n}</div>${ttRow('ผู้ป่วย', fmt(x.c))}${ttRow('อัตราป่วย', fmtRate(rate(x.c, x.p)))}${ttRow('ผู้เสียชีวิต', fmt(x.d))}${x.d ? ttRow('อัตราตาย', fmtRate(rate(x.d, x.p))) : ''}`;
    },
    onClick: (c) => {
      const s = st.get();
      if (level === 'prov') st.set(s.prov === c ? { prov: '', amp: '' } : { prov: c, amp: '', zone: String(A.prov[D.provByCode.get(c)].z) });
      else if (s.prov) st.set({ amp: s.amp === c ? '' : c });
      else { const p = A.amp[D.ampByCode.get(c)].p; st.set({ prov: p, amp: c, zone: String(A.prov[D.provByCode.get(p)].z) }); }
    },
  });
}

// ---------- ตาราง ----------
const COLS = [
  ['c', 'จำนวนผู้ป่วย'], ['r', 'อัตราป่วย<br>ต่อแสน'], ['d', 'ผู้เสียชีวิต'], ['dr', 'อัตราตาย<br>ต่อแสน'], ['cfr', 'อัตราป่วย<br>ตาย (%)'], ['yoy', 'เทียบ<br>ปีก่อน'],
];
function rowVals(idx, cf, r) {
  const c = sumIdx(r.byArea, idx), d = sumIdx(r.byAreaD, idx), p = sumIdx(cf.pop, idx);
  const prev = r.histArea ? sumIdx(r.histArea, idx) : null;
  return { c, d, p, r: rate(c, p), dr: rate(d, p), cfr: c ? (d / c) * 100 : null, prev, yoy: prev > 0 ? (c - prev) / prev : null };
}

function tableModel(s, cf, r) {
  const A = D.meta.areas;
  // ระดับของตาราง: เลือกจังหวัด -> อำเภอ, เลือกเขต -> จังหวัด, ไม่เลือก -> เขต (กดขยายดูจังหวัด)
  let rows = [];
  if (s.prov) {
    rows = units('amp', cf).filter((u) => u.prov === s.prov).map((u) => ({ ...u, kind: 'amp', v: rowVals(u.idx, cf, r) }));
  } else if (s.zone !== '') {
    rows = units('prov', cf).filter((u) => u.zone === +s.zone).map((u) => ({ ...u, kind: 'prov', v: rowVals(u.idx, cf, r) }));
  } else {
    const provs = units('prov', cf);
    for (const z of units('zone', cf)) {
      const zi = +z.code;
      rows.push({ ...z, kind: 'zone', v: rowVals(z.idx, cf, r) });
      provs.filter((p) => p.zone === zi).forEach((p) => rows.push({ ...p, kind: 'prov', child: true, parent: z.key, v: rowVals(p.idx, cf, r) }));
    }
    const unk = A.amp.map((a, i) => i).filter((i) => D.ampZone[i] < 0 && (!cf.area || cf.area[i]));
    if (unk.length && sumIdx(r.byArea, unk)) rows.push({ key: 'unk', name: 'ไม่ระบุพื้นที่', kind: 'unk', idx: unk, v: rowVals(unk, cf, r) });
  }
  return rows;
}

function drawTable(s, cf, r) {
  const rows = tableModel(s, cf, r);
  const all = rowVals(Array.from({ length: D.nA }, (_, i) => i).filter((i) => !cf.area || cf.area[i]), cf, r);
  const level = s.prov ? 'อำเภอ' : s.zone !== '' ? 'จังหวัด' : 'เขตสุขภาพ / จังหวัด';
  el.tblHint.textContent = s.prov ? `อำเภอใน ${areaLabel({ prov: s.prov })}` : s.zone !== '' ? `จังหวัดใน ${D.meta.areas.zones[+s.zone]}` : '';
  const k = sort.key, dir = sort.dir;
  const val = (x) => (k === 'name' ? x.name : x.v[k] ?? -Infinity);
  const cmp = (a, b) => (k === 'name' ? a.name.localeCompare(b.name, 'th') * dir : (val(a) - val(b)) * dir);
  let ordered;
  if (!s.prov && s.zone === '') {
    // เรียงภายในกลุ่มเขต (เขตเรียงตามลำดับเสมอ)
    const zones = rows.filter((x) => x.kind === 'zone');
    ordered = [];
    for (const z of zones) {
      ordered.push(z);
      if (openZones.has(z.key)) ordered.push(...rows.filter((x) => x.parent === z.key).sort(cmp));
    }
    ordered.push(...rows.filter((x) => x.kind === 'unk'));
  } else ordered = rows.sort(cmp);
  const maxC = Math.max(1, ...rows.filter((x) => x.kind !== 'zone').map((x) => x.v.c), ...(s.prov || s.zone !== '' ? [] : rows.map((x) => x.v.c)));
  const th = (key, label, l) => h('th', {
    class: (l ? 'l ' : '') + (sort.key === key ? 'sorted' : ''), scope: 'col',
    onclick: () => { sort = { key, dir: sort.key === key ? -sort.dir : key === 'name' ? 1 : -1 }; drawTable(st.get(), last.cf, last.r); },
    html: `${label} ${icon('sort')}`,
  });
  const tr = (x) => {
    const v = x.v;
    let nameCell;
    if (x.kind === 'zone') {
      const open = openZones.has(x.key);
      nameCell = h('button', { class: 'tog' + (open ? ' open' : ''), 'aria-expanded': open, html: `${icon('chev-r')}${x.name}`, onclick: () => {
        open ? openZones.delete(x.key) : openZones.add(x.key);
        drawTable(st.get(), last.cf, last.r);
      } });
    } else if (x.kind === 'prov' || x.kind === 'amp') {
      nameCell = h('button', { class: 'link', onclick: () => {
        const s = st.get(), A = D.meta.areas;
        if (x.kind === 'prov') st.set({ prov: x.code, amp: '', zone: String(A.prov[D.provByCode.get(x.code)].z) });
        else st.set({ amp: s.amp === x.code ? '' : x.code });
      } }, x.name);
    } else nameCell = x.name;
    const selected = (x.kind === 'amp' && s.amp === x.code);
    return h('tr', { class: [x.kind === 'zone' ? 'zone' : '', x.child ? 'child' : '', selected ? 'sel' : ''].join(' ') },
      h('td', { class: 'l' }, nameCell),
      h('td', { class: 'bar', style: { '--w': (x.kind === 'zone' ? 0 : (v.c / maxC) * 100) + '%' } }, h('span', null, fmt(v.c))),
      h('td', null, fmtRate(v.r)), h('td', null, fmt(v.d)), h('td', null, fmt2(v.dr ?? NaN)), h('td', null, v.cfr == null ? '–' : fmt2(v.cfr)),
      h('td', { html: v.prev == null ? '–' : deltaHTML(v.c, v.prev) }));
  };
  const table = h('table', { class: 'tbl' },
    h('thead', null, h('tr', null, th('name', level, true), COLS.map(([k, t]) => th(k, t)))),
    h('tbody', null, ordered.map(tr),
      h('tr', { class: 'grand' }, h('td', { class: 'l' }, 'รวม'), h('td', null, fmt(all.c)), h('td', null, fmtRate(all.r)), h('td', null, fmt(all.d)),
        h('td', null, fmt2(all.dr ?? NaN)), h('td', null, all.cfr == null ? '–' : fmt2(all.cfr)), h('td', { html: all.prev == null ? '–' : deltaHTML(all.c, all.prev) }))));
  const sc = el.tbl.scrollTop;
  el.tbl.replaceChildren(table);
  el.tbl.scrollTop = sc;
}

// ---------- พีระมิดอายุ-เพศ ----------
let pyrMeasure = 'c';
let curveMeasure = 'c';              // กราฟรายสัปดาห์: c = ผู้ป่วย, d = ผู้เสียชีวิต
function sumProfile(pf, keys) {
  if (!pf) return null;
  const parts = keys.map((k) => pf[k]).filter(Boolean);
  if (!parts.length) return null;
  const out = { pyr: {}, hosp: {}, dt: null, dr: null, dead: 0, n: 0 };
  for (const x of parts) {
    for (const [si, arr] of Object.entries(x.pyr)) { out.pyr[si] = out.pyr[si] || arr.map(() => 0); arr.forEach((v, i) => (out.pyr[si][i] += v)); }
    for (const [hi, v] of Object.entries(x.hosp)) out.hosp[hi] = (out.hosp[hi] || 0) + v;
    out.dt = out.dt ? out.dt.map((v, i) => v + x.dt[i]) : [...x.dt];
    out.dr = out.dr ? out.dr.map((v, i) => v + x.dr[i]) : [...x.dr];
    out.dead += x.dead; out.n += x.n;
  }
  return out;
}
function drawPyramid(s, cf, r, pf) {
  const m = D.meta;
  const p = sumProfile(pf, s.dz);
  el.pyrCtl.replaceChildren(seg([['c', 'จำนวน'], ['r', 'อัตรา']], pyrMeasure, (v) => { pyrMeasure = v; drawPyramid(st.get(), last.cf, last.r, pf); }, 'ค่าของพีระมิด'));
  const sexes = m.profile?.sex || [];
  const mi = sexes.findIndex((x) => /ชาย|male|^m/i.test(x)), fi = sexes.findIndex((x) => /หญิง|female|^f/i.test(x));
  if (!p || mi < 0 || fi < 0) {
    // ไม่มีข้อมูลเพศ: แสดงกลุ่มอายุจากยอดรายสัปดาห์แทน
    el.pyrLegend.innerHTML = '';
    const popAge = agePop(cf);
    const vals = Array.from(r.byAge, (c, g) => (pyrMeasure === 'r' ? rate(c, popAge[g]) ?? 0 : c));
    barChart(el.pyr, { labels: m.dims.age, values: vals, sel: new Set(s.age), fmt: pyrMeasure === 'r' ? fmtRate : fmt, onClick: (i) => toggle('age', i) });
    setNote(el.pyrNote, [tr('ผู้ป่วยตามกลุ่มอายุ ตามตัวกรอง ช่วงสัปดาห์ และพื้นที่ที่เลือก · คลิกแท่งเพื่อกรองอายุ', 'Cases by age group for the selected filters, weeks and area · click a bar to filter by age')]);
    return;
  }
  const male = p.pyr[mi] || m.dims.age.map(() => 0), female = p.pyr[fi] || m.dims.age.map(() => 0);
  const ps = popSexAge(s);
  const pm = ps[sexes[mi]] || ps['ชาย'], pfm = ps[sexes[fi]] || ps['หญิง'];
  const rm = male.map((v, i) => (pm ? rate(v, pm[i]) ?? 0 : 0)), rf = female.map((v, i) => (pfm ? rate(v, pfm[i]) ?? 0 : 0));
  const tm = male.reduce((a, b) => a + b, 0), tf = female.reduce((a, b) => a + b, 0);
  el.pyrLegend.innerHTML = `<span><i class="box" style="background:var(--male)"></i>ชาย ${fmt(tm)} ราย (${fmt1(pct(tm, tm + tf) ?? 0)}%)</span><span><i class="box" style="background:var(--female)"></i>หญิง ${fmt(tf)} ราย (${fmt1(pct(tf, tm + tf) ?? 0)}%)</span>`;
  const useR = pyrMeasure === 'r';
  pyramidChart(el.pyr, {
    labels: m.dims.age, male: useR ? rm : male, female: useR ? rf : female, names: ['ชาย', 'หญิง'], fmt: useR ? fmtRate : fmt,
    tip: (i, side) => {
      const c = side === 0 ? male[i] : female[i], rr = side === 0 ? rm[i] : rf[i];
      return [` ${side === 0 ? 'ชาย' : 'หญิง'} ${fmt(c)} ราย`, ` อัตราป่วย ${fmtRate(rr)} ต่อแสน`];
    },
  });
  setNote(el.pyrNote, ['ปีที่เลือกทั้งปี ตามพื้นที่ที่เลือก (รายงานรายผู้ป่วย)']);
}

// ---------- ลักษณะทางระบาดวิทยา: บุคคล · เวลา · สถานที่ ----------
/** อัตราส่วนชาย : หญิง แสดงแบบ 1 : xx.xx เสมอ (หญิงกี่คนต่อชาย 1 คน) */
const sexRatio = (m, f) => (m > 0 ? `1 : ${fmt2(f / m)}` : '–');
let hospAll = false;

const pctFmt = (vals) => { const t = vals.reduce((a, b) => a + b, 0) || 1; return (v) => `${fmt(v)} (${fmt1((v / t) * 100)}%)`; };
/** แท่งตั้งมีที่น้อย: แสดงเฉพาะร้อยละ จำนวนรายอยู่ใน tooltip */
const pctOnly = (vals) => { const t = vals.reduce((a, b) => a + b, 0) || 1; return (v) => `${fmt1((v / t) * 100)}%`; };
const pctTip = (vals) => { const t = vals.reduce((a, b) => a + b, 0) || 1; return (i) => [` ${fmt(vals[i])} ราย (${fmt1((vals[i] / t) * 100)}%)`]; };

function donutCard(title, ic, labels, values, colors, { center, onClick, foot, sel } = {}) {
  const cv = h('canvas', { 'aria-label': title });
  const tot = values.reduce((a, b) => a + b, 0) || 1;
  const legend = h('div', { class: 'donut-legend' }, labels.map((t, i) => h(onClick ? 'button' : 'div', {
    class: 'dl-row' + (sel && sel.length && !sel.includes(i) ? ' off' : ''), onclick: onClick ? () => onClick(i) : null,
  }, h('i', { style: { background: colors[i].startsWith('--') ? `var(${colors[i]})` : colors[i] } }), h('span', { class: 'dl-t' }, t),
    h('span', { class: 'dl-v' }, `${fmt1((values[i] / tot) * 100)}%`))));
  const box = h('div', { class: 'mini-card' }, h('div', { class: 'mc-title', html: `${icon(ic)}${title}` }),
    h('div', { class: 'donut-wrap' }, h('div', { class: 'donut-box' }, cv), legend), foot || '');
  requestAnimationFrame(() => { if (cv.isConnected) donutChart(cv, { labels, values, colors, center, onClick }); });
  return box;
}
function barCard(title, ic, opts, { height = 180, extra, cls = '' } = {}) {
  const cv = h('canvas', { 'aria-label': title });
  const box = h('div', { class: 'mini-card ' + cls }, h('div', { class: 'mc-title', html: `${icon(ic)}${title}` }),
    h('div', { class: 'chart-box', style: { height: height + 'px', minHeight: 0 } }, cv), extra || '');
  requestAnimationFrame(() => { if (cv.isConnected) barChart(cv, opts); });
  return box;
}

function drawEpi(s, cf, r, pf) {
  const m = D.meta, A = m.areas;
  const p = sumProfile(pf, s.dz);
  const hasDelay = !!p && m.profile?.delay_ok !== false;      // มีระยะเวลา/ประเภทสถานพยาบาลไหม (ข้อมูลระดับตำบลมีแค่เพศ × อายุ)
  const ptLabel = (x) => (x === 'OPD' ? 'ผู้ป่วยนอก (OPD)' : x === 'IPD' ? 'ผู้ป่วยใน (IPD)' : x);
  const accent = css('--series-this'), green = css('--brand-500');
  const cards = [];

  // เพศ (วงกลม + อัตราส่วน)
  if (p) {
    const sexes = m.profile.sex;
    const mi = sexes.findIndex((x) => /ชาย|male/i.test(x)), fi = sexes.findIndex((x) => /หญิง|female/i.test(x));
    const tm = mi >= 0 ? (p.pyr[mi] || []).reduce((a, b) => a + b, 0) : 0, tf = fi >= 0 ? (p.pyr[fi] || []).reduce((a, b) => a + b, 0) : 0;
    cards.push(donutCard('เพศ', 'gender', ['ชาย', 'หญิง'], [tm, tf], ['--male', '--female'], {
      center: [fmt(tm + tf), 'ราย'],
      foot: h('div', { class: 'ratio-line', html: `<span class="ratio-badge">ชาย : หญิง = <b>${sexRatio(tm, tf)}</b></span>` }),
    }));
  }
  // สัญชาติ: 2 อันดับแรก + อื่น ๆ
  const nat = m.dims.nation.map((n, i) => ({ n, v: r.byNat[i], i })).sort((a, b) => b.v - a.v);
  const top = nat.filter((x) => x.v > 0).slice(0, 2), rest = nat.filter((x) => !top.includes(x)).reduce((t, x) => t + x.v, 0);
  cards.push(donutCard('สัญชาติ', 'globe', [...top.map((x) => x.n), ...(rest ? ['อื่น ๆ (รวม)'] : [])], [...top.map((x) => x.v), ...(rest ? [rest] : [])],
    ['--series-this', '--brand-500', '--series-old'],
    { center: [fmt(r.total), 'ราย'], onClick: (j) => { if (j < top.length) toggle('nat', top[j].i); } }));
  // แผนการรักษา
  cards.push(donutCard('แผนการรักษา', 'bed', m.dims.ptype.map((x) => (x === 'OPD' ? 'ผู้ป่วยนอก' : x === 'IPD' ? 'ผู้ป่วยใน' : x)), Array.from(r.byPt), ['--series-this', '--series-last', '--series-old'],
    { center: [fmt(r.total), 'ราย'], sel: s.pt, onClick: (j) => toggle('pt', j) }));
  // ตัวเลขสำคัญ
  const statRow = (ic, t, v, d, cls = '') => h('div', { class: 'mc-stat ' + cls }, h('div', { class: 't', html: `${icon(ic)}${t}` }), h('div', { class: 'v num' }, v), d ? h('div', { class: 'd' }, d) : '');
  const kbox = h('div', { class: 'mini-card' }, h('div', { class: 'mc-title', html: `${icon('pulse')}${hasDelay ? 'ความรุนแรงและการเข้าถึงบริการ' : 'ความรุนแรง'}` }));
  kbox.append(statRow('pulse', 'ผู้เสียชีวิต', fmt(r.deaths), `อัตราป่วยตาย ${r.total ? fmt2(pct(r.deaths, r.total)) : '–'}%`, 'death'));
  let L, nb, known, within, medBin;
  if (hasDelay) {
    L = m.profile.delay; nb = L.length - 1;
    known = (arr) => arr.slice(0, nb).reduce((a, b) => a + b, 0);
    within = (arr, k) => arr.slice(0, k).reduce((a, b) => a + b, 0);
    medBin = (arr) => { const t = known(arr) / 2; let c = 0; for (let i = 0; i < nb; i++) { c += arr[i]; if (c >= t) return L[i]; } return '–'; };
    kbox.append(
      statRow('bed', 'มารักษาภายใน 2 วันหลังป่วย', `${fmt1(pct(within(p.dt, 3), known(p.dt)) ?? 0)}%`, `ค่ากลาง ${medBin(p.dt)}`),
      statRow('calendar', 'รายงานภายใน 7 วันหลังป่วย', `${fmt1(pct(within(p.dr, 5), known(p.dr)) ?? 0)}%`, `ค่ากลาง ${medBin(p.dr)}`));
  }
  cards.push(kbox);

  const row2 = [];
  if (hasDelay) {
    row2.push(barCard('ระยะเวลา เริ่มป่วย → เข้ารับการรักษา', 'bed', { labels: L.slice(0, nb), values: p.dt.slice(0, nb), fmt: pctOnly(p.dt.slice(0, nb)), tip: pctTip(p.dt.slice(0, nb)), color: green }));
    row2.push(barCard('ระยะเวลา เริ่มป่วย → รายงานเข้าระบบ', 'calendar', { labels: L.slice(0, nb), values: p.dr.slice(0, nb), fmt: pctOnly(p.dr.slice(0, nb)), tip: pctTip(p.dr.slice(0, nb)), color: green }));
    const hk = Object.keys(p.hosp).sort((a, b) => p.hosp[b] - p.hosp[a]);
    const shown = hospAll ? hk : hk.slice(0, 5);
    const allV = hk.map((k) => p.hosp[k]);
    const more = hk.length > 5 ? h('button', { class: 'btn sm ghost', onclick: () => { hospAll = !hospAll; drawEpi(st.get(), last.cf, last.r, pf); } },
      hospAll ? 'แสดง 5 อันดับแรก' : `แสดงทั้งหมด (${hk.length} ประเภท)`) : '';
    row2.push(barCard('ประเภทสถานพยาบาลที่รายงาน', 'home',
      { labels: shown.map((k) => m.profile.hosp[+k]), values: shown.map((k) => p.hosp[k]), horizontal: true, fmt: pctFmt(allV), color: green },
      { height: 26 + shown.length * 32, extra: more }));
  }
  el.access.replaceChildren(
    h('div', { class: 'mc-grid four' }, cards),
    row2.length ? h('div', { class: 'mc-grid two' }, row2) : '',
    h('p', { class: 'chart-note', html: `${icon('alert')}<span>สัญชาติ แผนการรักษา ผู้เสียชีวิต และพื้นที่ ตามตัวกรองและช่วงสัปดาห์${p ? (hasDelay ? ' · เพศ ระยะเวลา และประเภทสถานพยาบาล มาจากรายงานรายผู้ป่วยปีที่เลือกทั้งปีในพื้นที่ที่เลือก' : ' · เพศ นับตามวันเริ่มป่วย ทั้งปีในพื้นที่ที่เลือก') : ''} · คลิกกราฟเพื่อกรอง</span>` }));
}

function agePop(cf) {
  const m = D.meta;
  return m.dims.age.map((_, g) => {
    let p = 0;
    m.areas.amp.forEach((a, i) => { if (!cf.area || cf.area[i]) p += a.pa[g] || 0; });
    return p;
  });
}
function toggle(key, i) {
  const a = new Set(st.get()[key]);
  a.has(i) ? a.delete(i) : a.add(i);
  st.set({ [key]: [...a].sort((x, y) => x - y) });
}

// ---------- สรุปสถานการณ์อัตโนมัติ ----------
function drawSummary(s, cf, r, ms) {
  const m = D.meta, A = m.areas;
  const name = dzThai(s.dz);
  const pop = cf.popAll;
  const li = [];
  li.push(`ปี ${m.year} สัปดาห์ที่ ${s.w[0]}–${Math.min(s.w[1], m.week_max)} (${weekSpan(m.year, s.w[0], Math.min(s.w[1], m.week_max))}) พบผู้ป่วย${name} <b>${fmt(r.total)}</b> ราย อัตราป่วย <b>${fmtRate(rate(r.total, pop))}</b> ต่อแสนประชากร`
    + (r.deaths ? ` เสียชีวิต <b>${fmt(r.deaths)}</b> ราย (อัตราป่วยตาย ${fmt2(pct(r.deaths, r.total))}%)` : ' ไม่มีผู้เสียชีวิต'));
  const cmp = compareMedian(r.weekly, ms);
  if (cmp) {
    const word = { hi: '<span class="hi">สูงกว่า</span>', lo: '<span class="lo">ต่ำกว่า</span>', eq: 'ใกล้เคียง' }[cmp.status];
    li.push(`4 สัปดาห์ล่าสุดที่รายงานครบ (สัปดาห์ ${cmp.start}–${cmp.end}) มีผู้ป่วย <b>${fmt(cmp.cur)}</b> ราย ${word}ค่ามัธยฐาน ${D.nh} ปี (${fmt(cmp.med)} ราย, ${ratioText(cmp.ratio)})`);
  }
  // แนวโน้ม: 4 สัปดาห์ล่าสุดเทียบ 4 สัปดาห์ก่อนหน้า
  const end = completeWeek(), a1 = Math.max(1, end - 3), b0 = Math.max(1, a1 - 4);
  let cur = 0, prev = 0;
  for (let w = a1; w <= end; w++) cur += r.weekly[w];
  for (let w = b0; w < a1; w++) prev += r.weekly[w];
  if (prev > 0) {
    const d = ((cur - prev) / prev) * 100;
    li.push(`แนวโน้ม: 4 สัปดาห์ล่าสุด${Math.abs(d) < 10 ? 'ทรงตัว' : d > 0 ? '<span class="hi">เพิ่มขึ้น</span>' : '<span class="lo">ลดลง</span>'} ${d > 0 ? '+' : ''}${fmt1(d)}% เมื่อเทียบกับ 4 สัปดาห์ก่อนหน้า`);
  }
  if (r.hist) {
    let p = 0;
    for (let w = s.w[0]; w <= s.w[1]; w++) p += r.hist[0][w];
    if (p > 0) {
      const d = ((r.total - p) / p) * 100;
      li.push(`เทียบช่วงเดียวกันปี ${m.years[4]} (${fmt(p)} ราย) ${d > 0 ? '<span class="hi">เพิ่มขึ้น</span>' : '<span class="lo">ลดลง</span>'} ${fmt1(Math.abs(d))}%`);
    }
  }
  // กลุ่มอายุอัตราสูงสุด
  const pa = agePop(cf);
  let gi = -1, gr = 0;
  r.byAge.forEach((c, g) => { const v = rate(c, pa[g]) ?? 0; if (v > gr) { gr = v; gi = g; } });
  let gmax = 0;
  r.byAge.forEach((c, g) => { if (c > r.byAge[gmax]) gmax = g; });
  if (gi >= 0) li.push(`กลุ่มอายุที่อัตราป่วยสูงสุด <b>${m.dims.age[gi]} ปี</b> (${fmtRate(gr)} ต่อแสน) · พบผู้ป่วยมากที่สุดในกลุ่ม ${m.dims.age[gmax]} ปี (${fmt1(pct(r.byAge[gmax], r.total))}%)`);
  // พื้นที่อัตราสูงสุด
  const lvl = s.prov ? 'amp' : 'prov';
  const us = units(lvl, cf).filter((u) => (lvl === 'amp' ? u.prov === s.prov && !A.amp[u.idx[0]].x : true))
    .map((u) => ({ n: u.name, c: sumIdx(r.byArea, u.idx), r: rate(sumIdx(r.byArea, u.idx), sumIdx(cf.pop, u.idx)) }))
    .filter((u) => u.c >= 5 && u.r != null).sort((a, b) => b.r - a.r).slice(0, 3);
  if (us.length) li.push(`${lvl === 'amp' ? 'อำเภอ' : 'จังหวัด'}ที่อัตราป่วยสูงสุด: ${us.map((u) => `<b>${u.n}</b> (${fmtRate(u.r)})`).join(', ')}`);
  const hot = hotList(cf, r);
  if (hot && !s.prov) li.push(hot.list.length ? `จังหวัดที่ผู้ป่วยสูงกว่าค่ามัธยฐาน <span class="hi">${fmt(hot.list.length)} จังหวัด</span> เช่น ${hot.list.slice(0, 3).map((x) => x.name).join(', ')}` : 'ไม่มีจังหวัดที่ผู้ป่วยสูงกว่าค่ามัธยฐาน');
  el.summary.innerHTML = li.map((x) => `<li>${x}</li>`).join('');
}

// ---------- จังหวัดที่สูงกว่าค่ามัธยฐาน ----------
function hotList(cf, r) {
  if (!r.histAW) return null;
  const end = completeWeek(), start = Math.max(1, end - 3);
  const list = [];
  for (const u of units('prov', cf)) {
    if (u.code === '00' || D.meta.areas.prov[D.provByCode.get(u.code)]?.x) continue;   // ไม่ระบุจังหวัด ไม่ใช่พื้นที่
    let cur = 0, med = 0;
    for (let w = start; w <= end; w++) {
      let c = 0;
      const ys = [0, 0, 0, 0, 0];
      for (const i of u.idx) {
        c += r.aw[i * 54 + w];
        for (let y = 0; y < 5; y++) ys[y] += r.histAW[y][i * 54 + w];
      }
      cur += c;
      med += median(ys.slice(0, D.nh));
    }
    const ratio = med > 0 ? cur / med : cur > 0 ? Infinity : 0;
    if (cur >= 5 && ratio >= 1.2) list.push({ ...u, cur, med, ratio });
  }
  list.sort((a, b) => b.ratio - a.ratio || b.cur - a.cur);
  return { list, start, end };
}

function drawHot(s, cf, r) {
  const hot = hotList(cf, r);
  if (!hot) {
    el.hot.replaceChildren(h('div', { class: 'empty', html: `${icon('info')}<div>ไม่มีข้อมูลย้อนหลังเมื่อกรองอายุ/สัญชาติ/แผนการรักษา</div>` }));
    return;
  }
  const { list, start, end } = hot;
  if (!list.length) {
    el.hot.replaceChildren(h('div', { class: 'empty', html: `${icon('check')}<div>ไม่มีจังหวัดที่ผู้ป่วยสูงกว่าค่ามัธยฐาน<br><small>สัปดาห์ ${start}–${end}</small></div>` }));
    return;
  }
  const A = D.meta.areas;
  el.hot.replaceChildren(
    h('div', { style: { fontSize: '12.5px', color: 'var(--text-3)', marginBottom: '8px' } },
      `สัปดาห์ ${start}–${end} · ${list.length} จังหวัด · เรียงตามจำนวนเท่า`),
    h('div', { class: 'tbl-wrap', style: { maxHeight: '300px' } }, h('table', { class: 'tbl' },
      h('thead', null, h('tr', null, h('th', { class: 'l' }, 'จังหวัด'), h('th', null, 'ผู้ป่วย'), h('th', null, 'มัธยฐาน'), h('th', null, 'เท่า'))),
      h('tbody', null, list.slice(0, 40).map((x) => h('tr', null,
        h('td', { class: 'l' }, h('button', { class: 'link', onclick: () => st.set({ prov: x.code, amp: '', zone: String(A.prov[D.provByCode.get(x.code)].z) }) }, x.name)),
        h('td', null, fmt(x.cur)), h('td', null, fmt(x.med)),
        h('td', { html: `<span class="status hi" style="padding:1px 8px">${icon('up')}${isFinite(x.ratio) ? fmt2(x.ratio) : 'ใหม่'}</span>` })))))));
}

// ---------- CSV ----------
function curveCSV() {
  const { r, ms } = last, m = D.meta;
  const header = ['สัปดาห์', `ปี ${m.year}`, `ผู้เสียชีวิต ${m.year}`, ...m.years.slice(0, 5).reverse().map((y) => `ปี ${y}`), `ค่ามัธยฐาน ${D.nh} ปี`];
  const rows = [];
  for (let w = 1; w <= 53; w++) {
    rows.push([w, w <= m.week_max ? r.weekly[w] : '', w <= m.week_max ? r.weeklyD[w] : '',
      ...(r.hist ? r.hist.map((y) => y[w]) : ['', '', '', '', '']), ms ? ms.med[w] : '']);
  }
  return [header, rows];
}
function tableCSV() {
  const { s, cf, r } = last;
  const header = ['ระดับ', 'รหัส', 'พื้นที่', 'ผู้ป่วย', 'อัตราป่วยต่อแสน', 'ผู้เสียชีวิต', 'อัตราตายต่อแสน', 'อัตราป่วยตาย (%)', `ผู้ป่วยปี ${D.meta.years[4]} ช่วงเดียวกัน`];
  const rows = tableModel(s, cf, r).map((x) => [
    { zone: 'เขตสุขภาพ', prov: 'จังหวัด', amp: 'อำเภอ', unk: '' }[x.kind], x.code || '', x.name,
    x.v.c, x.v.r?.toFixed(3) ?? '', x.v.d, x.v.dr?.toFixed(3) ?? '', x.v.cfr?.toFixed(3) ?? '', x.v.prev ?? '']);
  return [header, rows];
}
