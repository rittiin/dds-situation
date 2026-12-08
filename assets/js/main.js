// จุดเริ่มต้น: โหลด meta, จัดการหน้า, ธีม, ลิงก์แชร์
import { $, $$, h, icon, toast, isDark, weekLabel } from './util.js';
import { D, loadMeta, loadYears } from './data.js';
import { tr, yr, EN, LANG, setLang, MONTHS } from './i18n.js';
import * as st from './state.js';
import { filterBar, showHelp, closePop } from './ui.js';
import { refreshTheme } from './charts.js';
import { errorBox } from './pages/common.js';

const loaders = {
  overview: () => import('./pages/overview.js'),
  situation: () => import('./pages/situation.js'),
  trend: () => import('./pages/trend.js'),
  maps: () => import('./pages/maps.js'),
  spread: () => import('./pages/spread.js'),
  daily: () => import('./pages/daily.js'),
};
let current = null;      // {name, mod}

async function show(name) {
  closePop();
  const main = $('#main');
  $$('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.page === name));
  let mod;
  try {
    mod = await loaders[name]();
  } catch (e) {
    main.replaceChildren(errorBox(e));
    return;
  }
  current = { name, mod };
  $('#page-top').replaceChildren();
  mod.mount(main);
  render();
  window.scrollTo({ top: 0 });
}

function render() {
  if (!current) return;
  const s = st.get();
  const { mod } = current;
  if (mod.filterBar) mod.filterBar(s);
  else filterBar(mod.filter);
  mod.update(s);
}

function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('dds-theme', t); } catch (e) { /* ไม่มีที่เก็บ ก็ใช้ได้ */ }
  syncThemeSwitch();
  refreshTheme();
  render();
}

function syncThemeSwitch() {
  $('#btn-theme').setAttribute('aria-checked', String(isDark()));
}

/** "2026-10-05 21:49" -> "5 ต.ค. 2569 21:49 น." / "5 Oct 2026 21:49" */
function stamp(g) {
  const x = String(g || '').match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}:\d{2})/);
  if (!x) return g || '';
  const d = +x[3], mo = MONTHS[+x[2] - 1], y = +x[1];
  return tr(`${d} ${mo} ${y + 543} ${x[4]} น.`, `${d} ${mo} ${y} ${x[4]}`);
}

function header(m) {
  $('#hero-period').textContent = tr(
    `ปี พ.ศ. ${m.year} ประเทศไทย · ${m.current === false ? `ทั้งปี (ถึงสัปดาห์ที่ ${m.week_max})` : `ถึงสัปดาห์ระบาดวิทยาที่ ${m.week_max} (${weekLabel(m.year, m.week_max)})`}`,
    `${yr(m.year)} Thailand · ${m.current === false ? `full year (to week ${m.week_max})` : `to epidemiological week ${m.week_max} (${weekLabel(m.year, m.week_max)})`}`);
  $('#sample-banner').hidden = !m.is_sample;
  $('#updated').innerHTML = `<span class="dot${m.current === false ? ' past' : ''}"></span>${tr('อัปเดตข้อมูลล่าสุด', 'Last updated')} ${stamp(m.generated)}`;
  $('#footer-source').textContent = `${tr('ประมวลผล', 'Updated')} ${stamp(m.generated)}`;
  document.documentElement.classList.toggle('past-year', m.current === false);
  const yb = $('#year-banner');
  yb.hidden = m.current !== false;
  if (m.current === false) {
    yb.replaceChildren();
    yb.innerHTML = `${icon('calendar')}<span>${tr(
      `กำลังดู<b>ข้อมูลย้อนหลังปี ${m.year}</b> · ค่ามัธยฐาน${D.nh < 5 ? `จาก ${D.nh} ปี` : ''} เทียบปี ${m.hist_years[0]}–${m.years[4]}${D.nh < 5 ? ` (ไม่มีข้อมูลก่อนปี ${m.hist_years[0]})` : ''}`,
      `Viewing <b>past data for ${yr(m.year)}</b> · ${D.nh}-year median from ${yr(m.hist_years[0])}–${yr(m.years[4])}${D.nh < 5 ? ` (no data before ${yr(m.hist_years[0])})` : ''}`)}</span>`;
    const latest = D.years?.latest;
    if (latest) yb.append(h('button', { type: 'button', onclick: () => { $('#year').value = latest; changeYear(latest); } }, tr(`กลับไปปีปัจจุบัน (${latest})`, `Back to current year (${yr(latest)})`)));
  }
}

/** ตัวเลือกปี: แสดงเมื่อมีข้อมูลมากกว่า 1 ปี */
function yearPicker(m) {
  const box = $('#year-pick');
  const ys = D.years?.years || [];
  box.hidden = ys.length < 2;
  if (ys.length < 2) return;
  const sel = $('#year');
  sel.replaceChildren(...ys.map((y) => h('option', { value: y.y, selected: y.y === m.year ? '' : null }, `${yr(y.y)}${y.current ? tr(' (ปีปัจจุบัน)', ' (current)') : ''}`)));
  sel.onchange = () => changeYear(+sel.value);
}

async function changeYear(y) {
  closePop();
  st.setYear(y);
  $('#main').replaceChildren(h('div', { class: 'loading' }, h('span', { class: 'spinner' }), tr(`กำลังโหลดข้อมูลปี ${y}…`, `Loading ${yr(y)}…`)));
  let m;
  try {
    m = await loadMeta(y);
  } catch (e) {
    $('#main').replaceChildren(errorBox(e));
    return;
  }
  header(m);
  yearPicker(m);
  const p = st.readHash();
  toast(tr(`แสดงข้อมูลปี ${m.year}`, `Showing ${yr(m.year)}`));
  await show(p);
}

/** ข้อความคงที่ใน index.html: data-en = ข้อความอังกฤษ · data-en-title / data-en-aria = แอตทริบิวต์ */
function applyStaticLang() {
  const btn = $('#btn-lang');
  $('#lang-label').textContent = EN ? 'ไทย' : 'EN';
  btn.title = EN ? 'เปลี่ยนเป็นภาษาไทย' : 'Switch to English';
  btn.setAttribute('aria-label', btn.title);
  btn.lang = EN ? 'th' : 'en';
  btn.addEventListener('click', () => setLang(EN ? 'th' : 'en'));
  if (!EN) return;
  document.title = 'Notifiable Communicable Disease Situation · Division of Epidemiology';
  $$('[data-en]').forEach((e) => { e.innerHTML = e.dataset.en; });
  $$('[data-en-title]').forEach((e) => { e.title = e.dataset.enTitle; });
  $$('[data-en-aria]').forEach((e) => { e.setAttribute('aria-label', e.dataset.enAria); });
}

async function boot() {
  applyStaticLang();
  // แถบตัวกรองติดใต้แถบเมนู: วัดความสูงจริงของแถบเมนู (เปลี่ยนตามขนาดจอ)
  const tabs = $('#tabs');
  const setTabsH = () => document.documentElement.style.setProperty('--tabs-h', tabs.offsetHeight + 'px');
  setTabsH();
  new ResizeObserver(setTabsH).observe(tabs);
  // ไม่มีไฟล์โลโก้ ให้ใช้ไอคอนแทน (ไม่ใช้ onerror ใน HTML เพราะ CSP ห้ามสคริปต์ในหน้า)
  const logo = $('#logo-img');
  if (logo) { logo.addEventListener('error', () => logo.remove()); if (logo.complete && !logo.naturalWidth) logo.remove(); }
  let m;
  try {
    await loadYears();
    const y = st.hashYear() ?? D.years?.latest ?? null;
    st.setYear(y);
    m = await loadMeta(y);
  } catch (e) {
    $('#main').replaceChildren(errorBox(e));
    return;
  }
  header(m);
  yearPicker(m);
  syncThemeSwitch();
  $('#btn-theme').addEventListener('click', () => setTheme(isDark() ? 'light' : 'dark'));
  $('#btn-help').addEventListener('click', showHelp);
  $('#btn-share').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.href); toast(tr('คัดลอกลิงก์แล้ว ส่งให้ผู้อื่นเปิดดูมุมมองเดียวกันได้', 'Link copied — others will see the same view')); }
    catch (e) { prompt(tr('คัดลอกลิงก์นี้', 'Copy this link'), location.href); }
  });
  $('#tabs').addEventListener('click', (e) => {
    const a = e.target.closest('a[data-page]');
    if (!a) return;
    e.preventDefault();
    if (current?.name === a.dataset.page) return;
    st.goto(a.dataset.page);
    show(a.dataset.page);
  });
  // เปิดลิงก์ใหม่ด้วยมือ (วาง URL) -> อ่านตัวกรองจากลิงก์
  addEventListener('hashchange', () => {
    const y = st.hashYear() ?? D.years?.latest ?? null;
    if (D.years && y !== D.meta?.year) { changeYear(y); return; }
    const p = st.readHash();
    show(p);
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!document.documentElement.dataset.theme) { syncThemeSwitch(); refreshTheme(); render(); } });
  st.subscribe(() => render());
  const page = st.readHash();
  await show(page);
}

boot();
