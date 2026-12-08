// ตัวช่วยทั่วไป: สร้าง DOM, จัดรูปแบบตัวเลข, สี, ดาวน์โหลด
import { tr, EN, MONTHS, LOCALE } from './i18n.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(e.dataset, v);
      else e.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    e.append(k.nodeType ? k : document.createTextNode(k));
  }
  return e;
}

export const icon = (name, cls = '') =>
  `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
export const iconEl = (name, cls) => h('span', { html: icon(name, cls), style: { display: 'contents' } });

const nf0 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf3 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
export const fmt = (v) => (v == null || !isFinite(v) ? '–' : nf0.format(Math.round(v)));
export const fmt1 = (v) => (v == null || !isFinite(v) ? '–' : nf1.format(v));
export const fmt2 = (v) => (v == null || !isFinite(v) ? '–' : nf2.format(v));
export const fmt3 = (v) => (v == null || !isFinite(v) ? '–' : nf3.format(v));
export const rate = (n, pop) => (pop > 0 ? (n * 1e5) / pop : null);
export const fmtRate = (v) => (v == null ? '–' : v >= 100 ? fmt1(v) : fmt2(v));
export const pct = (a, b) => (b > 0 ? (a / b) * 100 : null);
export const compact = (v) => {
  if (v == null) return '–';
  const a = Math.abs(v);
  if (a >= 1e6) return fmt1(v / 1e6) + tr(' ล้าน', 'M');
  if (a >= 1e4) return fmt1(v / 1e3) + 'K';
  return fmt(v);
};

export function quantile(a, q) {
  const s = a.filter((x) => x != null).sort((x, y) => x - y);
  if (!s.length) return null;
  const p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
  return s[lo] + (s[hi] - s[lo]) * (p - lo);
}

export function median(a) {
  const s = a.filter((x) => x != null).sort((x, y) => x - y);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const debounce = (fn, ms = 120) => {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};

export const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const isDark = () => {
  const t = document.documentElement.dataset.theme;
  if (t) return t === 'dark';
  return matchMedia('(prefers-color-scheme: dark)').matches;
};

// ลำดับสีเขียวสำหรับแผนที่ (คนละโทนกับกราฟที่เป็นน้ำเงิน/ส้ม)/ตารางความร้อน: ค่าน้อย -> มาก (คนละชุดสำหรับโหมดมืด)
const RAMP_LIGHT = ['#e3f2e1', '#bfe3b9', '#8ccb8a', '#4fa966', '#1f8248', '#0b5a30'];
const RAMP_DARK = ['#173222', '#1c4a2c', '#24683a', '#368d4d', '#5db26c', '#a5dba3'];
export const ramp = () => (isDark() ? RAMP_DARK : RAMP_LIGHT);
// สีตัวอักษรบนช่องสี
export const rampInk = (i) => (isDark() ? (i >= 4 ? '#0b1626' : '#edf1f7') : i >= 4 ? '#ffffff' : '#0f172a');

// สีแดงไล่ระดับ (ตารางความร้อนหน้าการกระจาย ให้ต่างจากแผนที่สีเขียว)
const RED_LIGHT = ['#fdf0ee', '#f9d3cd', '#f2a99f', '#e77b6e', '#d34d43', '#a92b26'];
const RED_DARK = ['#3a1f20', '#5a2627', '#80302f', '#ab3d37', '#d65b4e', '#f39b8c'];
export const redRamp = () => (isDark() ? RED_DARK : RED_LIGHT);

// สองขั้วโทนอ่อน (ตารางการกระจาย): น้ำเงิน · ฟ้า · ขาว · ชมพู · แดง = ต่ำกว่า … สูงกว่าค่ามัธยฐาน
const SOFT_LIGHT = ['#8fa3ef', '#b9c6f5', '#dde4fa', '#ffffff', '#fbdde3', '#f5b5c0', '#ec8d9c'];
const SOFT_DARK = ['#4b5fb0', '#36457f', '#283152', '#1d232c', '#4d2a33', '#743744', '#a14a5a'];
export const softDiverging = () => (isDark() ? SOFT_DARK : SOFT_LIGHT);
export const softInk = () => (isDark() ? '#edf1f7' : '#1b2230');

// สีสองขั้ว: ต่ำกว่า (น้ำเงิน) - ใกล้เคียง (เทา) - สูงกว่าค่ามัธยฐาน (แดง)
const DIV_LIGHT = ['#256abf', '#86b6ef', '#cde2fb', '#eef1f5', '#f9d0c4', '#ec8a6e', '#c4352b'];
const DIV_DARK = ['#3987e5', '#22609f', '#1c3554', '#252e3a', '#5a2a24', '#a8432f', '#f07a5f'];
export const diverging = () => (isDark() ? DIV_DARK : DIV_LIGHT);
/** อัตราส่วนต่อค่ามัธยฐาน -> ลำดับสี 0..6 (3 = ใกล้เคียง 0.8–1.2) */
export function ratioClass(r) {
  if (r == null || !isFinite(r)) return r === Infinity ? 6 : 3;
  if (r < 0.5) return 0;
  if (r < 0.65) return 1;
  if (r <= 0.8) return 2;
  if (r < 1.2) return 3;
  if (r < 1.5) return 4;
  if (r < 2) return 5;
  return 6;
}
export const divInk = (k) => (isDark() ? '#edf1f7' : k === 0 || k === 6 ? '#ffffff' : '#0f172a');

// ---------- สัปดาห์ระบาดวิทยา -> ช่วงวันที่ ----------
/** ปี พ.ศ., สัปดาห์ -> [วันอาทิตย์, วันเสาร์] (สัปดาห์ที่ 1 คือสัปดาห์ที่มีวันที่ 1 ม.ค.) */
export function weekDates(be, w) {
  const y = be - 543;
  const j = new Date(Date.UTC(y, 0, 1));
  const start = new Date(j.getTime() - j.getUTCDay() * 864e5 + (w - 1) * 7 * 864e5);
  return [start, new Date(start.getTime() + 6 * 864e5)];
}
/**
 * ช่วงวันที่จริงของสัปดาห์ a ถึง b: "4 ม.ค. – 7 พ.ย. 2569" · ข้ามปี: "28 ธ.ค. 2568 – 3 ม.ค. 2569"
 * (อังกฤษ: "4 Jan – 7 Nov 2026")
 */
export function weekSpan(be, a, b) {
  const d0 = weekDates(be, a)[0], d1 = weekDates(be, b)[1];
  const y = (d) => (EN ? d.getUTCFullYear() : d.getUTCFullYear() + 543);
  const dm = (d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return y(d0) === y(d1) ? `${dm(d0)} – ${dm(d1)} ${y(d1)}` : `${dm(d0)} ${y(d0)} – ${dm(d1)} ${y(d1)}`;
}
/** "สัปดาห์ 2–44 (4 ม.ค. – 7 พ.ย. 2569)" */
export const weekRangeText = (be, a, b, word = tr('สัปดาห์', 'weeks')) => `${word} ${a}–${b} (${weekSpan(be, a, b)})`;

export function weekLabel(be, w) {
  const [a, b] = weekDates(be, w);
  const d = (x) => `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`;
  return `${d(a)} – ${d(b)}`;
}

/** กราฟเส้นจิ๋ว (SVG) series: [{data, color, dash, width}] */
export function sparkline(series, { w = 120, h = 30, cls = 'spark', band } = {}) {
  const all = series.flatMap((s) => s.data).concat(band ? band.hi : []).filter((v) => v != null);
  const max = Math.max(1, ...all);
  const n = Math.max(...series.map((s) => s.data.length));
  const x = (i) => (n <= 1 ? w / 2 : (i / (n - 1)) * (w - 4) + 2);
  const y = (v) => h - 2 - (v / max) * (h - 4);
  const path = (d) => d.map((v, i) => (v == null ? '' : `${i && d[i - 1] != null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join('');
  let svg = `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">`;
  if (band) {
    const up = band.hi.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const dn = band.lo.map((v, i) => [i, v]).reverse().map(([i, v]) => `L${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    svg += `<path d="${up}${dn}Z" fill="var(--band-iqr)" stroke="none"/>`;
  }
  for (const s of series) {
    svg += `<path d="${path(s.data)}" fill="none" stroke="${s.color}" stroke-width="${s.width || 1.8}" ${s.dash ? 'stroke-dasharray="3 2.5"' : ''} stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  }
  return svg + '</svg>';
}

/** ช่วงชั้นแบบควอนไทล์ของค่าที่มากกว่า 0 (ข้อมูลเบ้มาก เช่น กทม. สูงกว่าที่อื่นหลายเท่า) */
export function breaks(values, k = 6) {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (!v.length) return [];
  const out = [];
  for (let i = 1; i < k; i++) {
    const q = v[Math.min(v.length - 1, Math.floor((i / k) * v.length))];
    if (!out.length || q > out[out.length - 1]) out.push(q);
  }
  return out;            // ค่าขอบบนของแต่ละชั้น (ยกเว้นชั้นสุดท้าย)
}
/** เลขกลม ๆ ที่ >= v (ใช้เสนอค่าขอบบน) */
export function niceCeil(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/**
 * สเกลสีของแผนที่/ตารางความร้อน
 * custom = {lo, hi, n}: แบ่งช่วงเท่ากันจากขอบล่างถึงขอบบน n ช่วง (ต่ำกว่าขอบล่างอยู่ช่วงแรก เกินขอบบนอยู่ช่วงสุดท้าย)
 * ไม่ระบุ = แบ่งอัตโนมัติตามควอนไทล์ของข้อมูล · ค่า 0 = ไม่มีรายงาน (สีพื้น)
 */
export function scaleFor(values, custom, pal = null) {
  const r = pal ? pal() : ramp();
  const ink = pal ? (i) => (isDark() ? (i >= 4 ? '#1a0b0a' : '#f6e9e7') : i >= 4 ? '#ffffff' : '#2a1210') : rampInk;
  if (custom && custom.hi > custom.lo) {
    const n = Math.max(3, Math.min(6, Math.round(custom.n) || 5));
    const step = (custom.hi - custom.lo) / n;
    const br = Array.from({ length: n - 1 }, (_, i) => custom.lo + step * (i + 1));
    const idx = Array.from({ length: n }, (_, i) => Math.round((i * 5) / (n - 1)));
    return { br, colors: idx.map((i) => r[i]), inks: idx.map((i) => ink(i)), custom: true, lo: custom.lo, hi: custom.hi };
  }
  const br = breaks(values);
  const idx = Array.from({ length: br.length + 1 }, (_, i) => i);
  return { br, colors: idx.map((i) => r[i]), inks: idx.map((i) => ink(i)), custom: false };
}

export const classOf = (v, br) => {
  if (!(v > 0)) return -1;
  let i = 0;
  while (i < br.length && v > br[i]) i++;
  return Math.min(i, 5);
};

export function download(name, blob) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/** CSV ที่ Excel เปิดภาษาไทยได้ (มี BOM) */
export function downloadCSV(name, header, rows) {
  const esc = (v) => {
    let s = v == null ? '' : String(v);
    // กันสูตร Excel แฝง (CSV injection): ข้อความที่ขึ้นต้นด้วย = + @ หรือ - ที่ไม่ใช่ตัวเลข ใส่ ' นำหน้า
    if (typeof v === 'string' && /^([=+@\t\r]|-(?![\d.]))/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  download(name, new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
}

/** บันทึก canvas หรือ svg เป็น PNG พร้อมหัวเรื่องและแหล่งข้อมูล */
export async function downloadPNG(name, el, title, sub) {
  const scale = 2;
  let w, hgt, draw;
  if (el.tagName === 'CANVAS') {
    w = el.clientWidth; hgt = el.clientHeight;
    draw = (ctx, x, y) => ctx.drawImage(el, x, y, w, hgt);
  } else {
    const r = el.getBoundingClientRect();
    w = r.width; hgt = r.height;
    const clone = el.cloneNode(true);
    // ใส่สีที่คำนวณแล้วลงใน svg ให้ภาพออกมาเหมือนบนจอ
    const src = el.querySelectorAll('path'), dst = clone.querySelectorAll('path');
    src.forEach((p, i) => {
      const cs = getComputedStyle(p);
      dst[i].setAttribute('style', `fill:${cs.fill};stroke:${cs.stroke};stroke-width:${cs.strokeWidth};opacity:${cs.opacity}`);
    });
    clone.setAttribute('width', w); clone.setAttribute('height', hgt);
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
    const img = new Image();
    await new Promise((ok, err) => { img.onload = ok; img.onerror = err; img.src = url; });
    draw = (ctx, x, y) => ctx.drawImage(img, x, y, w, hgt);
  }
  const pad = 24, head = 62, foot = 30;
  const c = document.createElement('canvas');
  c.width = (w + pad * 2) * scale; c.height = (hgt + head + foot) * scale;
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = css('--surface') || '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = css('--text');
  ctx.font = '600 18px "Plex Thai", sans-serif';
  ctx.fillText(title, pad, 30);
  ctx.fillStyle = css('--text-2');
  ctx.font = '400 13px "Plex Thai", sans-serif';
  ctx.fillText(sub || '', pad, 50);
  draw(ctx, pad, head);
  ctx.fillStyle = css('--text-3');
  ctx.font = '400 11px "Plex Thai", sans-serif';
  ctx.fillText(tr('ที่มา: ระบบเฝ้าระวัง 506 (DDS) กองระบาดวิทยา กรมควบคุมโรค', 'Source: Digital Disease Surveillance (DDS), Division of Epidemiology, Department of Disease Control'), pad, head + hgt + 20);
  c.toBlob((b) => download(name, b), 'image/png');
}

export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 2400);
}

// ---------- tooltip ----------
const tip = () => $('#tooltip');
export function showTip(html, ev) {
  const t = tip();
  t.innerHTML = html;
  t.hidden = false;
  moveTip(ev);
}
export function moveTip(ev) {
  const t = tip();
  const pt = ev.touches ? ev.touches[0] : ev;
  const r = t.getBoundingClientRect();
  let x = pt.clientX + 14, y = pt.clientY + 14;
  if (x + r.width > innerWidth - 8) x = pt.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = pt.clientY - r.height - 14;
  t.style.left = Math.max(8, x) + 'px';
  t.style.top = Math.max(8, y) + 'px';
}
export const hideTip = () => (tip().hidden = true);
export const ttRow = (k, v) => `<div class="tt-r"><span>${k}</span><span>${v}</span></div>`;
