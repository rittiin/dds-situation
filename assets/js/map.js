// แผนที่ choropleth แบบ SVG (จังหวัด / อำเภอ / ตำบล) ไม่พึ่งบริการแผนที่ภายนอก
import { h, scaleFor, classOf, fmt, showTip, moveTip, hideTip } from './util.js';
import { loadGeo } from './data.js';
import { tr } from './i18n.js';

const NS = 'http://www.w3.org/2000/svg';

/**
 * o: {
 *   level: 'prov' | 'amp' | 'tmb', prov?: รหัสจังหวัด (อำเภอ/ตำบลของจังหวัดเดียว),
 *   values: Map(code -> ค่า), scale?: สเกลจาก scaleFor (ใช้ร่วมกันหลายแผนที่), custom?: {lo, hi, n} สเกลกำหนดเอง, fmt?: (v) => ข้อความ,
 *   tip?: (code) => html, sel?: Set(code), focus?: Set(code) ขยายไปที่พื้นที่เหล่านี้,
 *   onClick?: (code) => void, legend?: ชื่อค่า, outline?: true วาดเส้นขอบจังหวัดทับ
 * }
 */
export async function drawMap(box, o) {
  const key = `${o.level}:${o.prov || ''}`;
  let st = box.$map;
  if (!st || st.key !== key) {
    const g = await geometry(o);
    st = build(box, g, key, o);
    box.$map = st;
  }
  st.o = o;
  const sc = o.scale || scaleFor([...o.values.values()], o.custom);
  const br = sc.br;
  st.scale = sc;
  for (const [c, p] of st.paths) {
    const v = o.values.get(c);
    const k = classOf(v, br);
    p.style.fill = k < 0 ? 'var(--map-zero)' : sc.colors[Math.min(k, sc.colors.length - 1)];
    p.classList.toggle('sel', !!o.sel?.has(c));
    p.classList.toggle('dim', !!(o.sel?.size && o.dimOthers && !o.sel.has(c)));
  }
  // ขยายไปที่พื้นที่ที่เลือก
  const fk = o.focus ? [...o.focus].sort().join() : '';
  if (fk !== st.focusKey) {
    st.focusKey = fk;
    zoomTo(st, o.focus);
  }
  legend(st.legend, sc, o);
  return st;
}

async function geometry(o) {
  if (o.level === 'prov') {
    const th = await loadGeo('th');
    return { w: th.w, h: th.h, shapes: th.p };
  }
  if (o.level === 'amp' && !o.prov) {
    const [a, th] = await Promise.all([loadGeo('amp'), loadGeo('th')]);
    return { w: a.w, h: a.h, shapes: a.a, outline: th.p };
  }
  const [pv, th] = await Promise.all([loadGeo('prov/' + o.prov), loadGeo('th')]);
  if (o.level === 'amp') return { w: th.w, h: th.h, shapes: pv.a, local: true };
  return { w: th.w, h: th.h, shapes: pv.t, outline: pv.a, local: true };
}

function build(box, g, key, o) {
  box.replaceChildren();
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'map-svg');
  svg.setAttribute('viewBox', `0 0 ${g.w} ${g.h}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('role', 'img');
  const paths = new Map();
  const gl = document.createElementNS(NS, 'g');
  for (const s of g.shapes) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', s.d);
    p.dataset.c = s.c;
    gl.append(p);
    paths.set(s.c, p);
  }
  svg.append(gl);
  if (g.outline) {
    const ol = document.createElementNS(NS, 'g');
    for (const s of g.outline) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', s.d);
      p.setAttribute('class', 'outline');
      ol.append(p);
    }
    svg.append(ol);
  }
  const lg = h('div', { class: 'map-legend' });
  box.append(svg, lg);
  const st = { key, svg, paths, legend: lg, full: [0, 0, g.w, g.h], local: g.local, o };
  const target = (e) => e.target.closest?.('path[data-c]');
  svg.addEventListener('pointermove', (e) => {
    const p = target(e);
    if (!p) return hideTip();
    if (st.o.tip) { if (tipFor !== p) { showTip(st.o.tip(p.dataset.c), e); tipFor = p; } else moveTip(e); }
  });
  let tipFor = null;
  svg.addEventListener('pointerleave', () => { hideTip(); tipFor = null; });
  svg.addEventListener('click', (e) => {
    const p = target(e);
    if (p && st.o.onClick) { hideTip(); st.o.onClick(p.dataset.c); }
  });
  if (g.local) requestAnimationFrame(() => zoomTo(st, null));
  return st;
}

function zoomTo(st, focus) {
  let vb = st.full;
  const els = focus && focus.size ? [...focus].map((c) => st.paths.get(c)).filter(Boolean) : st.local ? [...st.paths.values()] : [];
  if (els.length) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of els) {
      const b = p.getBBox();
      if (!b.width && !b.height) continue;
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
    }
    if (isFinite(x0)) {
      const pad = Math.max(x1 - x0, y1 - y0) * 0.08 + 2;
      vb = [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2];
    }
  }
  st.svg.setAttribute('viewBox', vb.map((v) => v.toFixed(1)).join(' '));
}

function legend(el, sc, o) {
  const f0 = o.fmt || fmt;
  const f = (v) => (v >= 100 ? fmt(v) : f0(v));
  const br = sc.br;
  const zero = h('span', null, h('i', { style: { display: 'inline-block', width: '14px', height: '10px', background: 'var(--map-zero)', border: '1px solid var(--line)', borderRadius: '2px', verticalAlign: '-1px', marginRight: '4px' } }), tr('0 = ไม่มีรายงาน', '0 = no reports'));
  if (!br.length && !sc.custom) { el.replaceChildren(zero, h('span', null, tr('· ไม่มีผู้ป่วยในพื้นที่/ช่วงที่เลือก', '· no cases in the selected area/period'))); return; }
  const n = sc.colors.length;
  // ค่าเป็นจำนวนคน (ผู้ป่วย/ผู้เสียชีวิต): ช่วงแบบจำนวนเต็ม เช่น 1 · 2 · 3 · 4–5 · 6–21 · ≥ 22
  const intMode = o.integer && !sc.custom && br.every((x) => Number.isInteger(x));
  const steps = sc.colors.map((c, i) => {
    let t;
    if (intMode) {
      const a = i === 0 ? 1 : br[i - 1] + 1, b = br[i];
      t = i === n - 1 ? `≥ ${f(a)}` : a >= b ? f(b) : `${f(a)}–${f(b)}`;
    } else if (i === 0) t = `≤ ${f(br[0])}`;
    else if (i === n - 1) t = sc.custom ? `≥ ${f(br[i - 1])}` : `> ${f(br[i - 1])}`;
    else t = `${f(br[i - 1])}–${f(br[i])}`;
    return h('span', null, h('i', { style: { background: c } }), h('em', null, t));
  });
  el.replaceChildren(
    o.legend ? h('span', null, o.legend) : '',
    h('div', { class: 'steps' }, steps), zero,
    h('span', { class: 'scale-tag' + (sc.custom ? ' on' : '') }, sc.custom ? tr('สเกลกำหนดเอง', 'Custom scale') : tr('สเกลอัตโนมัติ', 'Auto scale')));
}
