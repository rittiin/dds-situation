// โหลดไฟล์ข้อมูล แปลงเป็น typed array และรวมยอดตามตัวกรอง
import { median, quantile } from './util.js';
import { LANG, tr } from './i18n.js';

export const D = { meta: null, nA: 0, nG: 0, nP: 0, nN: 0, years: null, nh: 5 };
const cache = new Map();
let BASE = 'data/';             // โฟลเดอร์ของปีที่เลือก: data/<ปี พ.ศ.>/ (ข้อมูลรูปแบบเก่าไม่มีโฟลเดอร์ปี)

/**
 * ข้อความในไฟล์ข้อมูล (ชื่อโรค ชื่อพื้นที่ ฯลฯ) ถูกนำไปแสดงเป็น HTML หลายจุด
 * ตัดอักขระที่ใช้สร้างแท็ก/แอตทริบิวต์ทิ้งก่อนใช้ เผื่อข้อมูลต้นทางมีค่าแปลกปลอม (ชื่อจริงไม่มีอักขระเหล่านี้)
 */
function cleanText(v) {
  // แทนด้วยอักขระหน้าตาเหมือนกันที่ไม่มีผลกับ HTML (เช่น กลุ่มอายุ "<1" ยังอ่านได้)
  if (typeof v === 'string') return /[<>"'`]/.test(v) ? v.replace(/</g, '﹤').replace(/>/g, '﹥').replace(/`/g, '').replace(/"/g, '”').replace(/'/g, '’') : v;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) if (typeof v[i] !== 'number') v[i] = cleanText(v[i]); return v; }
  if (v && typeof v === 'object') { for (const k of Object.keys(v)) v[k] = cleanText(v[k]); return v; }
  return v;
}

async function getJSON(path, root = false) {
  const v = D.meta && !root ? `?v=${encodeURIComponent(D.meta.generated)}` : `?t=${Math.floor(Date.now() / 6e5)}`;
  const r = await fetch((root ? 'data/' : BASE) + path + v);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const j = await r.json();
  // ไฟล์ตัวเลขล้วน (รายโรค/สรุป/รายวัน) ข้ามได้ ตรวจเฉพาะไฟล์ที่มีข้อความ
  return /^(meta|years|tb\/|pf\/)/.test(path) ? cleanText(j) : j;
}

/** รายการปีที่มีข้อมูล (data/years.json) · ไม่มีไฟล์ = ข้อมูลรูปแบบเก่า มีปีเดียว */
export async function loadYears() {
  try {
    D.years = await getJSON('years.json', true);
  } catch (e) {
    D.years = null;
  }
  return D.years;
}

/** เปลี่ยนปี: ล้างแคชข้อมูลของปีเดิม (ยกเว้นแผนที่) แล้วโหลด meta ของปีใหม่ */
export async function loadMeta(year) {
  if (D.years) {
    const ok = D.years.years.some((y) => y.y === year);
    BASE = `data/${ok ? year : D.years.latest}/`;
  }
  for (const k of [...cache.keys()]) if (!k.startsWith('geo/')) cache.delete(k);
  tbIndex = null;
  D.meta = null;
  const m = await getJSON('meta.json');
  // ปีย้อนหลังที่ใช้หาค่ามัธยฐาน (ปีเก่าอาจมีไม่ครบ 5 ปี) · hist เรียง [ปีที่แล้ว, 2, 3, 4, 5 ปีก่อน]
  if (!m.hist_years) m.hist_years = m.years.slice(0, 5);
  D.nh = m.hist_years.length;
  D.meta = m;
  const A = m.areas;
  D.nA = A.amp.length;
  D.nG = m.dims.age.length;
  D.nP = m.dims.ptype.length;
  D.nN = m.dims.nation.length;
  D.provByCode = new Map(A.prov.map((p, i) => [p.c, i]));
  D.ampByCode = new Map(A.amp.map((a, i) => [a.c, i]));
  // อำเภอ -> ลำดับจังหวัด / เขต
  D.ampProv = new Int16Array(D.nA);
  D.ampZone = new Int16Array(D.nA);
  A.amp.forEach((a, i) => {
    const pi = D.provByCode.get(a.p) ?? -1;
    D.ampProv[i] = pi;
    D.ampZone[i] = pi >= 0 ? A.prov[pi].z : -1;
  });
  D.provAmps = A.prov.map(() => []);
  A.amp.forEach((a, i) => { if (D.ampProv[i] >= 0) D.provAmps[D.ampProv[i]].push(i); });
  D.dz = new Map(m.diseases.map((d) => [d.k, d]));
  return m;
}

export const dzName = (k, lang = LANG) => {
  const d = D.dz.get(k);
  return d ? (lang === 'en' ? d.en : d.th) : k;
};
export const dzLabel = (keys) => {
  if (!keys.length) return tr('ยังไม่ได้เลือกโรค', 'No disease selected');
  if (keys.length === 1) return dzName(keys[0]);
  return tr(`${dzName(keys[0])} และอีก ${keys.length - 1} โรค`, `${dzName(keys[0])} and ${keys.length - 1} more`);
};

// ---------- ข้อมูลรายโรค ----------

function decode(j) {
  const { nA, nG, nP, nN } = D;
  const L = j.k.length;
  const W = new Uint8Array(L), A = new Uint16Array(L), G = new Uint8Array(L), P = new Uint8Array(L), N = new Uint8Array(L);
  let k = 0;
  for (let i = 0; i < L; i++) {
    k += j.k[i];
    let x = k;
    const n = x % nN; x = (x - n) / nN;
    const p = x % nP; x = (x - p) / nP;
    const g = x % nG; x = (x - g) / nG;
    const a = x % nA;
    N[i] = n; P[i] = p; G[i] = g; A[i] = a; W[i] = (x - a) / nA;
  }
  const Dd = new Int32Array(L);
  let di = 0;
  for (let i = 0; i < j.di.length; i++) { di += j.di[i]; Dd[di] = j.dv[i]; }

  const HL = j.hk.length, HW = new Uint8Array(HL), HA = new Uint16Array(HL);
  k = 0;
  for (let i = 0; i < HL; i++) { k += j.hk[i]; HA[i] = k % nA; HW[i] = (k - HA[i]) / nA; }

  const NL = j.nk.length, NW = new Uint8Array(NL), NG = new Uint8Array(NL), NP = new Uint8Array(NL), NN = new Uint8Array(NL);
  k = 0;
  for (let i = 0; i < NL; i++) {
    k += j.nk[i];
    let x = k;
    const n = x % nN; x = (x - n) / nN;
    const p = x % nP; x = (x - p) / nP;
    const g = x % nG;
    NN[i] = n; NP[i] = p; NG[i] = g; NW[i] = (x - g) / nG;
  }
  return {
    L, W, A, G, P, N, C: Int32Array.from(j.c), D: Dd,
    HL, HW, HA, H: Int32Array.from(j.h),
    NL, NW, NG, NP, NN, NH: Int32Array.from(j.n),
  };
}

/** โหลดข้อมูลหลายโรค (คืน array ตามลำดับ) */
export async function loadDiseases(dt, keys) {
  return Promise.all(keys.map(async (k) => {
    const id = `${dt}/${k}`;
    if (!cache.has(id)) {
      cache.set(id, getJSON(`dz/${dt}/${k}.json`).then(decode).catch((e) => { cache.delete(id); throw e; }));
    }
    return cache.get(id);
  }));
}

// ---------- ตัวกรอง ----------

/** f: {zone, prov, amp, border, age[], pt[], nat[], w:[a,b]} -> mask ที่ใช้วนลูปเร็ว */
export function compile(f) {
  const { nA, nG, nP, nN, meta } = D;
  const A = meta.areas;
  let area = null;
  const hasArea = f.zone !== '' || f.prov || f.amp || f.border !== '';
  if (hasArea) {
    area = new Uint8Array(nA);
    const zi = f.zone === '' ? -1 : +f.zone;
    const pi = f.prov ? D.provByCode.get(f.prov) : -1;
    const ai = f.amp ? D.ampByCode.get(f.amp) : -1;
    const b = f.border === '' ? null : +f.border;
    for (let i = 0; i < nA; i++) {
      if (ai >= 0 && i !== ai) continue;
      if (pi >= 0 && D.ampProv[i] !== pi) continue;
      if (zi >= 0 && D.ampZone[i] !== zi) continue;
      if (b != null && A.amp[i].b !== b) continue;
      area[i] = 1;
    }
  }
  const mk = (sel, n) => {
    if (!sel || !sel.length || sel.length >= n) return null;
    const m = new Uint8Array(n);
    sel.forEach((i) => (m[i] = 1));
    return m;
  };
  const g = mk(f.age, nG), p = mk(f.pt, nP), n = mk(f.nat, nN);
  // ประชากรที่ใช้หารอัตรา: ตามพื้นที่ และกลุ่มอายุ (สัญชาติ/ประเภทผู้ป่วยไม่มีประชากรแยก)
  const pop = new Float64Array(nA);
  let popAll = 0;
  for (let i = 0; i < nA; i++) {
    const a = A.amp[i];
    let v = a.pop;
    if (g) { v = 0; for (let k = 0; k < nG; k++) if (g[k]) v += a.pa[k] || 0; }
    pop[i] = v;
    if (!area || area[i]) popAll += v;
  }
  return { w1: f.w[0], w2: f.w[1], area, g, p, n, demo: !!(g || p || n), pop, popAll };
}

/**
 * รวมยอดทุกอย่างที่หน้าสถานการณ์ใช้ในรอบเดียว
 * weekly/weeklyD = ทุกสัปดาห์ (ไม่สนช่วงสัปดาห์) ส่วนที่เหลือนับเฉพาะในช่วงสัปดาห์
 * hist = [ปีที่แล้ว, 2..5 ปีก่อน] รายสัปดาห์ หรือ null เมื่อข้อมูลย้อนหลังกรองตามเงื่อนไขนี้ไม่ได้
 */
export function aggregate(sets, cf, { areaWeek = false } = {}) {
  const { nA, nG, nP, nN } = D;
  const weekly = new Float64Array(54), weeklyD = new Float64Array(54);
  const byArea = new Float64Array(nA), byAreaD = new Float64Array(nA);
  const byAge = new Float64Array(nG), byPt = new Float64Array(nP), byNat = new Float64Array(nN);
  const aw = areaWeek ? new Float64Array(nA * 54) : null;
  let total = 0, deaths = 0;
  const { w1, w2, area, g, p, n } = cf;
  for (const s of sets) {
    const { L, W, A, G, P, N, C, D: Dd } = s;
    for (let i = 0; i < L; i++) {
      const a = A[i];
      if (area && !area[a]) continue;
      if (g && !g[G[i]]) continue;
      if (p && !p[P[i]]) continue;
      if (n && !n[N[i]]) continue;
      const w = W[i], c = C[i], d = Dd[i];
      weekly[w] += c;
      weeklyD[w] += d;
      if (aw) aw[a * 54 + w] += c;
      if (w < w1 || w > w2) continue;
      total += c; deaths += d;
      byArea[a] += c; byAreaD[a] += d;
      byAge[G[i]] += c; byPt[P[i]] += c; byNat[N[i]] += c;
    }
  }
  const h = history(sets, cf, { areaWeek });
  return { weekly, weeklyD, total, deaths, byArea, byAreaD, byAge, byPt, byNat, aw, ...h };
}

/** ข้อมูลย้อนหลัง 5 ปี: ตามพื้นที่ (ไม่มีกรองอายุ/สัญชาติ/ประเภท) หรือระดับประเทศ (มีกรองแต่ไม่กรองพื้นที่) */
export function history(sets, cf, { areaWeek = false } = {}) {
  const { nA } = D;
  const { w1, w2, area, g, p, n, demo } = cf;
  if (demo && area) return { hist: null, histArea: null, histAW: null };
  const hist = [0, 1, 2, 3, 4].map(() => new Float64Array(54));
  const histArea = demo ? null : new Float64Array(nA);          // ปีที่แล้ว ในช่วงสัปดาห์ ตามพื้นที่
  const histAW = areaWeek && !demo ? [0, 1, 2, 3, 4].map(() => new Float64Array(nA * 54)) : null;
  for (const s of sets) {
    if (!demo) {
      const { HL, HW, HA, H } = s;
      for (let i = 0; i < HL; i++) {
        const a = HA[i];
        if (area && !area[a]) continue;
        const w = HW[i], o = i * 5;
        for (let y = 0; y < 5; y++) hist[y][w] += H[o + y];
        if (histAW) for (let y = 0; y < 5; y++) histAW[y][a * 54 + w] += H[o + y];
        if (w >= w1 && w <= w2) histArea[a] += H[o];
      }
    } else {
      const { NL, NW, NG, NP, NN, NH } = s;
      for (let i = 0; i < NL; i++) {
        if (g && !g[NG[i]]) continue;
        if (p && !p[NP[i]]) continue;
        if (n && !n[NN[i]]) continue;
        const w = NW[i], o = i * 5;
        for (let y = 0; y < 5; y++) hist[y][w] += NH[o + y];
      }
    }
  }
  return { hist, histArea, histAW };
}

/** ค่ามัธยฐาน ควอไทล์ 1/3 ต่ำสุด สูงสุด ของ 5 ปี รายสัปดาห์ */
export function medianSeries(hist) {
  if (!hist || !D.nh) return null;
  hist = hist.slice(0, D.nh);
  const med = new Float64Array(54), lo = new Float64Array(54), hi = new Float64Array(54);
  const q1 = new Float64Array(54), q3 = new Float64Array(54);
  for (let w = 1; w <= 53; w++) {
    const v = hist.map((y) => y[w]);
    med[w] = median(v);
    q1[w] = quantile(v, 0.25);
    q3[w] = quantile(v, 0.75);
    lo[w] = Math.min(...v);
    hi[w] = Math.max(...v);
  }
  return { med, lo, hi, q1, q3 };
}

/** ยอดสะสมรายสัปดาห์ */
export function cumulate(a, upto = 53) {
  const out = new Float64Array(54);
  let t = 0;
  for (let w = 1; w <= 53; w++) { if (w <= upto) t += a[w]; out[w] = t; }
  return out;
}

/** สัปดาห์ที่รายงานครบแล้ว (ไม่รวมช่วงที่ยังเข้าไม่ครบ) */
export const completeWeek = () => Math.max(1, D.meta.week_max - D.meta.lag_weeks);

/**
 * เทียบ N สัปดาห์ล่าสุดที่ครบแล้ว กับค่ามัธยฐาน 5 ปี
 * สถานะ: >= 1.2 เท่า สูงกว่า, <= 0.8 เท่า ต่ำกว่า
 */
export function compareMedian(weekly, med, n = 4) {
  if (!med) return null;
  const end = completeWeek(), start = Math.max(1, end - n + 1);
  let a = 0, b = 0;
  for (let w = start; w <= end; w++) { a += weekly[w]; b += med.med[w]; }
  const ratio = b > 0 ? a / b : a > 0 ? Infinity : null;
  const status = ratio == null ? 'eq' : ratio >= 1.2 ? 'hi' : ratio <= 0.8 ? 'lo' : 'eq';
  return { start, end, cur: a, med: b, ratio, status };
}

// ---------- รวมตามระดับพื้นที่ ----------

/** level: 'zone' | 'prov' | 'amp' -> [{key, code, name, idx[]}] */
export function units(level, cf) {
  const A = D.meta.areas;
  const inArea = (i) => !cf || !cf.area || cf.area[i];
  if (level === 'zone') {
    return A.zones.map((z, zi) => ({ key: 'z' + zi, code: String(zi), name: z, idx: A.amp.map((_, i) => i).filter((i) => D.ampZone[i] === zi && inArea(i)) }))
      .filter((u) => u.idx.length);
  }
  if (level === 'prov') {
    return A.prov.map((p, pi) => ({ key: p.c, code: p.c, name: p.n, zone: p.z, idx: D.provAmps[pi].filter(inArea) }))
      .filter((u) => u.idx.length);
  }
  return A.amp.map((a, i) => ({ key: a.c, code: a.c, name: a.n, prov: a.p, idx: [i] })).filter((u) => inArea(u.idx[0]));
}

export const sumIdx = (arr, idx) => { let s = 0; for (const i of idx) s += arr[i]; return s; };

// ---------- ข้อมูลรายตำบล ----------

let tbIndex = null;
export async function loadTbIndex() {
  if (!D.meta.tambon) return null;
  if (!tbIndex) tbIndex = getJSON('tb/index.json').catch(() => null);
  return tbIndex;
}
export async function loadTambon(keys, prov) {
  const idx = await loadTbIndex();
  return Promise.all(keys.filter((k) => idx?.files?.[k]?.[prov] != null).map(async (k) => {
    const id = `tb/${k}/${prov}`;
    if (!cache.has(id)) cache.set(id, getJSON(`${id}.json`).catch((e) => { cache.delete(id); throw e; }));
    return cache.get(id);
  }));
}

// ---------- แผนที่ ----------
export async function loadGeo(kind) {
  const id = 'geo/' + kind;
  if (!cache.has(id)) cache.set(id, getJSON(`geo/${kind}.json`, true).catch((e) => { cache.delete(id); throw e; }));
  return cache.get(id);
}

// ---------- ไฟล์สรุปต่อพื้นที่ ----------
/** คีย์ไฟล์สรุปของพื้นที่ที่เลือก: จังหวัด / z<เขต> / TH */
export const areaKey = (s) => (s.prov ? s.prov : s.zone !== '' && s.zone != null ? `z${s.zone}` : 'TH');
function cached(id, path) {
  if (!cache.has(id)) cache.set(id, getJSON(path).catch(() => null));
  return cache.get(id);
}
export const loadOv = (dt, key) => cached(`ov/${dt}/${key}`, `ov/${dt}/${key}.json`);
export const loadOvProv = (dt) => cached(`ov/${dt}/_prov`, `ov/${dt}/_prov.json`);
export const loadDaily = (key) => (D.meta.daily ? cached(`dv/${key}`, `dv/${key}.json`) : Promise.resolve(null));
export const loadProfile = (key) => (D.meta.profile ? cached(`pf/${key}`, `pf/${key}.json`) : Promise.resolve(null));

/** ประชากรเพศ x อายุ ของพื้นที่ (ระดับจังหวัด/เขต/ประเทศ) {เพศ: [อายุ]} */
export function popSexAge(s) {
  const out = {};
  for (const p of D.meta.areas.prov) {
    if (p.x || !p.ps) continue;
    if (s.prov && p.c !== s.prov) continue;
    if (!s.prov && s.zone !== '' && p.z !== +s.zone) continue;
    for (const [sx, arr] of Object.entries(p.ps)) {
      out[sx] = out[sx] || arr.map(() => 0);
      arr.forEach((v, i) => (out[sx][i] += v));
    }
  }
  return out;
}

/**
 * คาดการณ์ผู้ป่วยรายสัปดาห์ (ฤดูกาล 5 ปี x ระดับปัจจุบัน)
 * ระดับ = ผู้ป่วย 4 สัปดาห์ล่าสุดที่รายงานครบ ÷ ค่ามัธยฐานของสัปดาห์เดียวกัน
 * ค่าคาดการณ์ = ค่ามัธยฐานของสัปดาห์นั้น x ระดับ · ช่วง = ควอไทล์ 1–3 x ระดับ
 * ครอบคลุมสัปดาห์ที่รายงานยังไม่ครบ (nowcast) และ h สัปดาห์ข้างหน้า
 */
export function forecast(weekly, hist, { k = 4, h = 4 } = {}) {
  if (!hist) return null;
  const ms = medianSeries(hist);
  const W = D.meta.week_max, E = completeWeek();
  let a = 0, b = 0;
  for (let w = Math.max(1, E - k + 1); w <= E; w++) { a += weekly[w]; b += ms.med[w]; }
  if (!(b > 0)) return null;
  const ratio = Math.min(5, Math.max(0.2, a / b));
  const from = E + 1, to = Math.min(53, W + h);
  const fc = new Float64Array(54), lo = new Float64Array(54), hi = new Float64Array(54);
  let next = 0, nextLo = 0, nextHi = 0;
  for (let w = from; w <= to; w++) {
    fc[w] = ms.med[w] * ratio;
    lo[w] = Math.min(ms.q1[w] * ratio, fc[w] * 0.85);
    hi[w] = Math.max(ms.q3[w] * ratio, fc[w] * 1.15);
    if (w > W) { next += fc[w]; nextLo += lo[w]; nextHi += hi[w]; }
  }
  let last = 0;
  for (let w = Math.max(1, E - h + 1); w <= E; w++) last += weekly[w];
  return { ratio, from, to, fc, lo, hi, next, nextLo, nextHi, nextFrom: W + 1, nextTo: to, last, ms };
}
