// สถานะตัวกรองของทั้งเว็บ + เก็บลงลิงก์ (#/หน้า?ตัวกรอง) เพื่อแชร์มุมมองเดียวกันได้
import { D } from './data.js';

export const PAGES = ['situation', 'trend', 'maps', 'spread', 'daily', 'overview'];
let S = null;
let page = 'situation';
let year = null;                 // ปี พ.ศ. ที่เลือก (null = ปีล่าสุด)
const subs = new Set();

function pickDefaultDz(n = 1) {
  const ds = D.meta.diseases.map((d) => d.k);
  const pref = ['15', '78', '31', '26', '27', '66'];
  const out = pref.filter((k) => ds.includes(k));
  for (const k of ds) if (!out.includes(k)) out.push(k);
  return out.slice(0, n);
}

export function defaults() {
  const m = D.meta;
  const [a, b, c] = pickDefaultDz(3);
  const dengue = ['26', '27', '66'].filter((k) => D.dz.has(k));
  return {
    dt: 'o', dz: [a], zone: '', prov: '', amp: '', w: [1, Math.max(1, m.week_max)],
    age: [], pt: [], nat: [], border: '',
    measure: 'r',                                  // c = ผู้ป่วย, r = อัตราป่วย, d = ผู้เสียชีวิต, m = อัตราตาย
    cum: false,                                    // กราฟรายสัปดาห์แบบสะสม
    mapScale: { r: null, c: null, d: null, m: null },       // สเกลสีกำหนดเอง ต่อค่าที่แสดง {lo, hi, n} หรือ null = อัตโนมัติ
    six: false,                                    // หน้ากราฟเส้น: แสดงทั้ง 6 ปี
    trend: [a, b, c].map((dz) => ({ dz: dz || a, zone: '', prov: '', amp: '' })),
    cmp: dengue.length === 3 ? dengue : [a, b, c].map((x) => x || a),
    cmpLevel: 'prov', cmpScale: 'own',
    spreadLevel: 'prov', overMed: true,
    tb: { dz: [], prov: '', amp: '', tmb: '', sex: [], moo: 0 },
  };
}

export const get = () => S;
export const getPage = () => page;

export function set(patch, { silent = false } = {}) {
  S = { ...S, ...patch };
  writeHash();
  if (!silent) subs.forEach((f) => f(S, patch));
}
export function subscribe(f) { subs.add(f); return () => subs.delete(f); }

export function reset(keys) {
  const d = defaults();
  const patch = {};
  for (const k of keys) patch[k] = d[k];
  set(patch);
}

/** จำนวนตัวกรองที่ไม่ใช่ค่าเริ่มต้น (ใช้แสดงบนปุ่ม) */
export function activeMore() {
  return [S.age.length, S.pt.length, S.nat.length, S.border !== ''].filter(Boolean).length;
}

// ---------- ลิงก์ ----------
const SIMPLE = ['dt', 'zone', 'prov', 'amp', 'border', 'measure', 'cmpLevel', 'cmpScale', 'spreadLevel'];
const LISTS = ['dz', 'age', 'pt', 'nat', 'cmp'];

function writeHash() {
  const d = defaults();
  const q = new URLSearchParams();
  for (const k of SIMPLE) if (S[k] !== d[k]) q.set(k, S[k]);
  for (const k of LISTS) if (S[k].join() !== d[k].join()) q.set(k, S[k].join('.'));
  if (S.w[0] !== d.w[0] || S.w[1] !== d.w[1]) q.set('w', S.w.join('-'));
  if (S.six) q.set('six', '1');
  if (S.cum) q.set('cum', '1');
  const ms = Object.entries(S.mapScale).filter(([, v]) => v).map(([k, v]) => `${k}~${v.lo}~${v.hi}~${v.n}`);
  if (ms.length) q.set('ms', ms.join('_'));
  if (!S.overMed) q.set('om', '0');
  if (JSON.stringify(S.trend) !== JSON.stringify(d.trend)) q.set('tr', S.trend.map((t) => [t.dz, t.zone, t.prov, t.amp].join('~')).join('_'));
  const tb = S.tb;
  if (tb.dz.length || tb.prov || tb.amp || tb.tmb || tb.sex.length || tb.moo) {
    q.set('tb', [tb.dz.join('.'), tb.prov, tb.amp, tb.tmb, tb.sex.join('.'), tb.moo].join('~'));
  }
  if (year && D.years && year !== D.years.latest) q.set('y', year);
  const s = q.toString();
  const url = `#/${page}${s ? '?' + s : ''}`;
  if (location.hash !== url) history.replaceState(null, '', url);
}

export function readHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [p, qs] = raw.split('?');
  page = PAGES.includes(p) ? p : 'situation';   // ลิงก์เก่า #/tambon -> หน้ารายงานสถานการณ์ (ส่วนรายตำบลอยู่ท้ายหน้า)
  const d = defaults();
  const s = { ...d };
  const q = new URLSearchParams(qs || '');
  for (const k of SIMPLE) if (q.has(k)) s[k] = q.get(k);
  const ints = new Set(['age', 'pt', 'nat']);
  for (const k of LISTS) {
    if (!q.has(k)) continue;
    const v = q.get(k).split('.').filter((x) => x !== '');
    s[k] = ints.has(k) ? v.map(Number) : v;
  }
  s.dz = s.dz.filter((k) => D.dz.has(k));
  if (!s.dz.length) s.dz = d.dz;
  s.cmp = s.cmp.filter((k) => D.dz.has(k));
  while (s.cmp.length < 3) s.cmp.push(d.cmp[s.cmp.length]);
  if (q.has('w')) {
    const [a, b] = q.get('w').split('-').map(Number);
    if (a >= 1 && b >= a) s.w = [a, Math.min(b, 53)];
  }
  s.six = q.get('six') === '1';
  s.cum = q.get('cum') === '1';
  s.mapScale = { r: null, c: null, d: null, m: null };
  for (const x of (q.get('ms') || '').split('_').filter(Boolean)) {
    const [k, lo, hi, n] = x.split('~');
    if (k in s.mapScale && +hi > +lo) s.mapScale[k] = { lo: +lo, hi: +hi, n: +n || 5 };
  }
  s.overMed = q.get('om') !== '0';
  if (q.has('tr')) {
    const tr = q.get('tr').split('_').map((x) => {
      const [dz, zone, prov, amp] = x.split('~');
      return { dz: D.dz.has(dz) ? dz : d.dz[0], zone: zone || '', prov: prov || '', amp: amp || '' };
    });
    if (tr.length === 3) s.trend = tr;
  }
  if (q.has('tb')) {
    const [dz, prov, amp, tmb, sex, moo] = q.get('tb').split('~');
    s.tb = { dz: (dz || '').split('.').filter(Boolean), prov: prov || '', amp: amp || '', tmb: tmb || '',
      sex: (sex || '').split('.').filter((x) => x !== '').map(Number), moo: +moo || 0 };
  }
  S = sanitize(s, d);
  return page;
}

/**
 * ตรวจค่าที่อ่านจากลิงก์ทุกตัวกับรายการที่เว็บรู้จัก (ลิงก์แชร์เป็นข้อความที่ใครก็แต่งได้)
 * ค่าที่ไม่รู้จักกลับเป็นค่าเริ่มต้น จึงไม่มีข้อความแปลกปลอมจากลิงก์ไปถึงหน้าเว็บ
 */
function sanitize(s, d) {
  const A = D.meta.areas;
  const oneOf = (v, list, def) => (list.includes(v) ? v : def);
  const zoneOk = (z) => z === '' || (/^\d{1,2}$/.test(z) && +z < A.zones.length);
  const provOk = (p) => p === '' || D.provByCode.has(p);
  const ampOk = (a, p) => a === '' || (D.ampByCode.has(a) && (!p || a.slice(0, 2) === p));
  const idx = (list, n) => list.filter((x) => Number.isInteger(x) && x >= 0 && x < n);
  s.dt = oneOf(s.dt, D.meta.dt.map((x) => x.k), d.dt);
  s.measure = oneOf(s.measure, ['c', 'r', 'd', 'm'], d.measure);
  s.cmpLevel = oneOf(s.cmpLevel, ['prov', 'amp', 'zone'], d.cmpLevel);
  s.cmpScale = oneOf(s.cmpScale, ['own', 'shared'], d.cmpScale);
  s.spreadLevel = oneOf(s.spreadLevel, ['zone', 'prov', 'amp'], d.spreadLevel);
  s.border = s.border === '' || (/^\d{1,2}$/.test(s.border) && +s.border < A.border.length) ? s.border : '';
  if (!zoneOk(s.zone)) s.zone = '';
  if (!provOk(s.prov)) s.prov = '';
  if (!ampOk(s.amp, s.prov)) s.amp = '';
  s.age = idx(s.age, D.nG);
  s.pt = idx(s.pt, D.nP);
  s.nat = idx(s.nat, D.nN);
  s.w = s.w.map((x) => Math.max(1, Math.min(53, Math.round(+x) || 1)));
  s.trend = s.trend.map((t) => ({ dz: t.dz, zone: zoneOk(t.zone) ? t.zone : '', prov: provOk(t.prov) ? t.prov : '',
    amp: ampOk(t.amp, t.prov) ? t.amp : '' }));
  const tb = s.tb;
  s.tb = { dz: tb.dz.filter((k) => D.dz.has(k)), prov: provOk(tb.prov) ? tb.prov : '', amp: ampOk(tb.amp, tb.prov) ? tb.amp : '',
    tmb: /^\d{6}$/.test(tb.tmb) ? tb.tmb : '', sex: tb.sex.filter((x) => Number.isInteger(x) && x >= 0 && x < 10),
    moo: Number.isInteger(tb.moo) && tb.moo >= 0 && tb.moo < 100 ? tb.moo : 0 };
  for (const k of Object.keys(s.mapScale)) {
    const v = s.mapScale[k];
    if (v && !(isFinite(v.lo) && isFinite(v.hi) && v.n >= 3 && v.n <= 6)) s.mapScale[k] = null;
  }
  return s;
}

/** ปีจากลิงก์ (อ่านก่อนโหลด meta) */
export function hashYear() {
  const m = location.hash.match(/[?&]y=(\d{4})/);
  return m ? +m[1] : null;
}
export const getYear = () => year;
/** เปลี่ยนปี: เก็บตัวกรองเดิมไว้ในลิงก์ก่อน แล้วค่อยตรวจกับ meta ของปีใหม่ด้วย readHash() */
export function setYear(y) {
  year = y;
  if (S) writeHash();
}

export function goto(p) {
  page = p;
  writeHash();
}
