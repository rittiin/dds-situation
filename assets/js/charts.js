// กราฟ (Chart.js): เส้นรายสัปดาห์เทียบปีก่อน/ช่องทางระดับประจำถิ่น 5 ปี และกราฟแท่ง
import { css, fmt, fmt1, fmtRate, weekLabel, median } from './util.js';
import { D, medianSeries, cumulate } from './data.js';

const Chart = window.Chart;
const FONT = "'Plex Thai', 'IBM Plex Sans Thai', system-ui, sans-serif";
Chart.defaults.font.family = FONT;
Chart.defaults.font.size = 12.5;
Chart.defaults.animation.duration = 350;
Chart.defaults.maintainAspectRatio = false;

const live = new Set();
// กราฟที่ถูก destroy แล้ว canvas เป็น null: ต้องเอาออกจากรายการ ไม่งั้นวาดกราฟถัดไปจะพัง
const gone = (c) => !c.canvas || !c.canvas.isConnected;
export function refreshTheme() {
  for (const c of live) {
    if (gone(c)) { if (c.canvas) c.destroy(); live.delete(c); continue; }
    c.$retheme?.();
    c.update('none');
  }
}
function track(c) {
  for (const x of live) if (gone(x)) { if (x.canvas) x.destroy(); live.delete(x); }
  live.add(c);
  return c;
}

function baseScales(yTitle) {
  return {
    x: { grid: { display: false }, border: { color: css('--line-strong') }, ticks: { color: css('--axis'), maxRotation: 0, autoSkipPadding: 8 } },
    y: {
      beginAtZero: true, grid: { color: css('--grid') }, border: { display: false },
      ticks: { color: css('--axis'), callback: (v) => fmt(v), maxTicksLimit: 6, padding: 6 },
      title: yTitle ? { display: true, text: yTitle, color: css('--text-3'), font: { size: 12 } } : undefined,
    },
  };
}
function tooltipStyle() {
  return {
    backgroundColor: css('--surface'), titleColor: css('--text'), bodyColor: css('--text-2'), footerColor: css('--text-3'),
    borderColor: css('--line'), borderWidth: 1, padding: 11, cornerRadius: 11, boxPadding: 5,
    titleFont: { weight: '600', family: FONT }, bodyFont: { family: FONT }, footerFont: { family: FONT, weight: '400', size: 11.5 },
    usePointStyle: true,
  };
}

// แรเงาช่วงสัปดาห์ที่เลือก และสัปดาห์ที่รายงานยังไม่ครบ
const bands = {
  id: 'bands',
  beforeDatasetsDraw(chart, _a, o) {
    const { ctx, chartArea: ca, scales: { x } } = chart;
    if (!o || !x) return;
    // ป้ายแกน x เป็นเลขสัปดาห์ (กราฟคาดการณ์เริ่มไม่ที่สัปดาห์ 1)
    const labels = chart.data.labels;
    const px = (w) => { let i = labels.indexOf(w); if (i < 0) i = w < labels[0] ? 0 : labels.length - 1; return x.getPixelForValue(i); };
    const half = (x.getPixelForValue(1) - x.getPixelForValue(0)) / 2;
    ctx.save();
    if (o.range && (o.range[0] > 1 || o.range[1] < o.max)) {
      ctx.fillStyle = css('--range');
      ctx.fillRect(px(o.range[0]) - half, ca.top, px(o.range[1]) - px(o.range[0]) + half * 2, ca.bottom - ca.top);
    }
    if (o.inc) {
      ctx.fillStyle = css('--incomplete');
      const a = px(o.inc[0]) - half, b = px(o.inc[1]) + half;
      ctx.fillRect(a, ca.top, b - a, ca.bottom - ca.top);
    }
    ctx.restore();
  },
};

/**
 * เส้นรายสัปดาห์ หรือสะสม
 * o: {weekly, hist|null, years[6], weekMax, lag, range, six, cum, yTitle}
 */
export function weeklyChart(canvas, o) {
  const weeks = Array.from({ length: 53 }, (_, i) => i + 1);
  const wm = o.weekMax, incFrom = wm - o.lag + 1;
  const be = o.years[5];
  // โหมดสะสม: สะสมแต่ละปีก่อน แล้วค่อยหาค่ากลาง (มัธยฐานของยอดสะสม)
  const thisArr = o.cum ? cumulate(o.weekly, wm) : o.weekly;
  const hist = o.hist ? (o.cum ? o.hist.map((y) => cumulate(y)) : o.hist) : null;
  const ms = medianSeries(hist);
  const thisYear = weeks.map((w) => (w <= wm ? thisArr[w] : null));
  const yrs = o.years;
  const build = () => {
    const ds = [];
    if (ms) {
      ds.push({ label: `ต่ำสุด ${D.nh} ปี`, data: weeks.map((w) => ms.lo[w]), borderWidth: 0, pointRadius: 0, fill: false, order: 10, $aux: 1 });
      ds.push({ label: `สูงสุด ${D.nh} ปี`, data: weeks.map((w) => ms.hi[w]), borderWidth: 0, pointRadius: 0, backgroundColor: css('--band-range'), fill: '-1', order: 10, $aux: 1 });
      ds.push({ label: 'Q1', data: weeks.map((w) => ms.q1[w]), borderWidth: 0, pointRadius: 0, fill: false, order: 9, $aux: 1 });
      ds.push({ label: 'Q3', data: weeks.map((w) => ms.q3[w]), borderWidth: 0, pointRadius: 0, backgroundColor: css('--band-iqr'), fill: '-1', order: 9, $aux: 1 });
      if (o.six) {
        for (let y = D.nh - 1; y >= 1; y--) {
          ds.push({ label: `ปี ${yrs[4 - y]}`, data: weeks.map((w) => hist[y][w]), borderColor: css('--series-old'), borderWidth: 1.2,
            pointRadius: 0, pointHoverRadius: 3, tension: 0.3, order: 5 });
        }
      }
      ds.push({ label: `ค่ามัธยฐาน ${D.nh} ปี`, data: weeks.map((w) => ms.med[w]), borderColor: css('--series-median'),
        borderDash: [6, 4], borderWidth: 1.8, pointRadius: 0, pointHoverRadius: 4, tension: 0.3, order: 3 });
      ds.push({ label: `ปี ${yrs[4]}`, data: weeks.map((w) => hist[0][w]), borderColor: css('--series-last'), backgroundColor: css('--series-last'),
        borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.3, order: 2 });
    }
    ds.push({
      label: o.label ? `${o.label} ปี ${yrs[5]}` : `ปี ${yrs[5]}`, data: thisYear, borderColor: css(o.color || '--series-this'), backgroundColor: css(o.color || '--series-this'),
      borderWidth: 3, pointRadius: 0, pointHoverRadius: 5, tension: 0.3, order: 1,
      segment: { borderDash: (c) => (c.p1DataIndex + 1 >= incFrom ? [5, 4] : undefined) },
    });
    return ds;
  };
  const cfg = {
    type: 'line',
    data: { labels: weeks, datasets: build() },
    options: {
      interaction: { mode: 'index', intersect: false },
      scales: baseScales(o.yTitle || (o.cum ? 'ผู้ป่วยสะสม' : 'จำนวนผู้ป่วย')),
      plugins: {
        legend: { display: false },
        bands: { range: o.cum ? null : o.range, max: wm, inc: wm >= 1 && o.lag > 0 ? [Math.max(1, incFrom), wm] : null },
        tooltip: {
          ...tooltipStyle(),
          filter: (it) => !it.dataset.$aux && it.raw != null,
          itemSort: (a, b) => a.dataset.order - b.dataset.order,
          callbacks: {
            title: (it) => {
              const w = +it[0].label;
              return `สัปดาห์ที่ ${w} · ${weekLabel(be, w)}`;
            },
            label: (it) => ` ${it.dataset.label}: ${fmt(it.raw)}`,
            footer: (it) => {
              const w = +it[0].label;
              const lines = [];
              if (ms) lines.push(`ช่วงควอไทล์ 1–3: ${fmt(ms.q1[w])}–${fmt(ms.q3[w])} · ต่ำสุด–สูงสุด: ${fmt(ms.lo[w])}–${fmt(ms.hi[w])}`);
              if (w >= incFrom && w <= wm) lines.push('สัปดาห์นี้รายงานยังเข้าไม่ครบ');
              return lines;
            },
          },
        },
      },
    },
    plugins: [bands],
  };
  let c = Chart.getChart(canvas);
  const retheme = () => { c.data.datasets = build(); Object.assign(c.options.scales, baseScales(cfg.options.scales.y.title?.text)); Object.assign(c.options.plugins.tooltip, tooltipStyle()); };
  if (c) {
    c.data.datasets = build();
    c.options.scales = cfg.options.scales;
    c.options.plugins.bands = cfg.options.plugins.bands;
    c.options.plugins.tooltip.callbacks = cfg.options.plugins.tooltip.callbacks;
    c.$retheme = retheme;
    c.update();
    return c;
  }
  c = new Chart(canvas, cfg);
  c.$retheme = retheme;
  return track(c);
}

// ค่าที่ปลายแท่ง
const barLabels = {
  id: 'barLabels',
  afterDatasetsDraw(chart, _a, o) {
    if (!o || o.off) return;
    const { ctx } = chart;
    const meta = chart.getDatasetMeta(0);
    const horiz = chart.options.indexAxis === 'y';
    ctx.save();
    ctx.font = `500 12px ${FONT}`;
    ctx.fillStyle = css('--text-2');
    meta.data.forEach((el, i) => {
      const v = chart.data.datasets[0].data[i];
      if (!v) return;
      const t = o.fmt ? o.fmt(v) : fmt(v);
      if (horiz) { ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(t, el.x + 6, el.y); }
      else { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(t, el.x, el.y - 4); }
    });
    ctx.restore();
  },
};

/** o: {labels, values, horizontal, color?, fmt?, sel?: index set, onClick?(i), tip?(i)->[lines], yTitle} */
export function barChart(canvas, o) {
  const color = () => o.labels.map((_, i) => (o.sel && o.sel.size && !o.sel.has(i) ? css('--accent-line') : o.color || css('--series-this')));
  const max = Math.max(1, ...o.values);
  const sc = baseScales(o.yTitle);
  const valAxis = o.horizontal ? 'x' : 'y';
  if (o.horizontal) {
    sc.x = { ...sc.y, title: undefined };
    sc.y = { grid: { display: false }, border: { color: css('--line-strong') }, ticks: { color: css('--text-2'), autoSkip: false } };
  }
  sc[valAxis].suggestedMax = max * (o.horizontal ? 1.45 : 1.18);
  // ไม่มีเส้นตารางและแกนค่าหลังแท่ง (มีตัวเลขที่ปลายแท่งแล้ว)
  sc[valAxis].grid = { display: false };
  sc[valAxis].ticks = { display: false };
  sc[valAxis].border = { display: false };
  sc[valAxis].title = undefined;
  const data = {
    labels: o.labels,
    datasets: [{ data: o.values, backgroundColor: color(), borderRadius: 5, borderSkipped: 'start', maxBarThickness: 44, categoryPercentage: 0.78 }],
  };
  const cfg = {
    type: 'bar', data,
    options: {
      indexAxis: o.horizontal ? 'y' : 'x', scales: sc,
      onClick: o.onClick ? (_e, els) => els.length && o.onClick(els[0].index) : undefined,
      onHover: (e, els) => { e.native.target.style.cursor = o.onClick && els.length ? 'pointer' : 'default'; },
      plugins: {
        legend: { display: false },
        barLabels: { fmt: o.fmt },
        tooltip: {
          ...tooltipStyle(),
          callbacks: { label: (it) => (o.tip ? o.tip(it.dataIndex) : ` ${o.fmt ? o.fmt(it.raw) : fmt(it.raw)}`) },
        },
      },
    },
    plugins: [barLabels],
  };
  let c = Chart.getChart(canvas);
  if (c) {
    c.data.labels = o.labels;
    c.data.datasets[0].data = o.values;
    c.data.datasets[0].backgroundColor = color();
    c.options.scales = sc;
    c.options.onClick = cfg.options.onClick;
    c.options.plugins.tooltip.callbacks = cfg.options.plugins.tooltip.callbacks;
    c.options.plugins.barLabels = cfg.options.plugins.barLabels;
    c.$retheme = () => { c.data.datasets[0].backgroundColor = color(); };
    c.update();
    return c;
  }
  c = new Chart(canvas, cfg);
  c.$retheme = () => { c.data.datasets[0].backgroundColor = color(); };
  return track(c);
}

/** เส้นธรรมดาหลายเส้น o: {labels, series:[{label, data, color, dash}], yTitle, be} */
export function linesChart(canvas, o) {
  const build = () => o.series.map((s, i) => ({
    label: s.label, data: s.data, borderColor: css(s.color), backgroundColor: css(s.color),
    borderWidth: i === 0 ? 2.5 : 2, borderDash: s.dash, pointRadius: 0, pointHoverRadius: 4, tension: 0.3,
  }));
  const tt = () => ({ ...tooltipStyle(), callbacks: { title: (it) => `สัปดาห์ที่ ${it[0].label}${o.be ? ' · ' + weekLabel(o.be, +it[0].label) : ''}`, label: (it) => ` ${it.dataset.label}: ${fmt(it.raw)}` } });
  let c = Chart.getChart(canvas);
  if (c) {
    c.data.labels = o.labels; c.data.datasets = build();
    c.$retheme = () => { c.data.datasets = build(); Object.assign(c.options.scales, baseScales(o.yTitle)); };
    c.update();
    return c;
  }
  c = new Chart(canvas, {
    type: 'line', data: { labels: o.labels, datasets: build() },
    options: { interaction: { mode: 'index', intersect: false }, scales: baseScales(o.yTitle), plugins: { legend: { display: false }, tooltip: tt() } },
  });
  c.$retheme = () => { c.data.datasets = build(); Object.assign(c.options.scales, baseScales(o.yTitle)); Object.assign(c.options.plugins.tooltip, tt()); };
  return track(c);
}

/** พีระมิดอายุ-เพศ o: {labels(อายุ), male[], female[], fmt, names:[ชาย, หญิง], tip?(i, side)} */
export function pyramidChart(canvas, o) {
  const f = o.fmt || fmt;
  const max = Math.max(1, ...o.male, ...o.female) * 1.28;
  const build = () => [
    { label: o.names[0], data: o.male.map((v) => -v), backgroundColor: css('--male'), borderRadius: 4, borderSkipped: false, barPercentage: 0.86, categoryPercentage: 0.9 },
    { label: o.names[1], data: o.female, backgroundColor: css('--female'), borderRadius: 4, borderSkipped: false, barPercentage: 0.86, categoryPercentage: 0.9 },
  ];
  const labels = [...o.labels].reverse ? o.labels : o.labels;
  const lbl = {
    id: 'pyrLabels',
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      ctx.save();
      ctx.font = `500 11.5px ${FONT}`;
      ctx.fillStyle = css('--text-2');
      ctx.textBaseline = 'middle';
      chart.data.datasets.forEach((ds, di) => {
        chart.getDatasetMeta(di).data.forEach((el, i) => {
          const v = Math.abs(ds.data[i]);
          if (!v) return;
          ctx.textAlign = di === 0 ? 'right' : 'left';
          ctx.fillText(f(v), el.x + (di === 0 ? -5 : 5), el.y);
        });
      });
      ctx.restore();
    },
  };
  const cfg = {
    type: 'bar',
    data: { labels, datasets: build() },
    options: {
      indexAxis: 'y',
      scales: {
        x: { stacked: true, min: -max, max, grid: { display: false }, border: { display: false }, ticks: { display: false } },
        y: { stacked: true, reverse: true, grid: { display: false }, border: { display: false }, ticks: { color: css('--text-2') } },
      },
      plugins: {
        legend: { display: false },
        tooltip: { ...tooltipStyle(), callbacks: { title: (it) => `อายุ ${it[0].label} ปี`, label: (it) => (o.tip ? o.tip(it.dataIndex, it.datasetIndex) : ` ${it.dataset.label}: ${f(Math.abs(it.raw))}`) } },
      },
    },
    plugins: [lbl],
  };
  let c = Chart.getChart(canvas);
  if (c) { live.delete(c); c.destroy(); }
  c = new Chart(canvas, cfg);
  c.$retheme = () => { c.data.datasets = build(); c.options.scales.y.ticks.color = css('--text-2'); };
  return track(c);
}

/** คาดการณ์: จริง (ทึบ) + nowcast/คาดการณ์ (ประ) + ช่วง o: {weekly, fc (จาก forecast()), weekMax, from, be} */
export function forecastChart(canvas, o) {
  const F = o.fc, W = o.weekMax;
  const start = Math.max(1, F.from - 12), end = F.to;
  const weeks = []; for (let w = start; w <= end; w++) weeks.push(w);
  const build = () => [
    { label: 'ต่ำ', data: weeks.map((w) => (w >= F.from ? F.lo[w] : null)), borderWidth: 0, pointRadius: 0, fill: false, $aux: 1 },
    { label: 'สูง', data: weeks.map((w) => (w >= F.from ? F.hi[w] : null)), borderWidth: 0, pointRadius: 0, backgroundColor: css('--fc-band'), fill: '-1', $aux: 1 },
    { label: `ค่ามัธยฐาน ${D.nh} ปี`, data: weeks.map((w) => F.ms.med[w]), borderColor: css('--series-median'), borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0, tension: 0.3 },
    { label: 'รายงานแล้ว', data: weeks.map((w) => (w <= W ? o.weekly[w] : null)), borderColor: css('--series-this'), backgroundColor: css('--series-this'), borderWidth: 2.5, pointRadius: 2.5, tension: 0.3 },
    { label: 'คาดการณ์', data: weeks.map((w) => (w >= F.from - 1 ? (w === F.from - 1 ? o.weekly[w] : F.fc[w]) : null)), borderColor: css('--series-this'), borderDash: [5, 4], borderWidth: 2.5, pointRadius: (c) => (c.dataIndex + start >= F.from ? 3 : 0), pointStyle: 'rectRot', tension: 0.3 },
  ];
  const cfg = {
    type: 'line', data: { labels: weeks, datasets: build() },
    options: {
      interaction: { mode: 'index', intersect: false },
      scales: baseScales('จำนวนผู้ป่วย'),
      plugins: {
        legend: { display: false },
        bands: { inc: [F.from, W], max: W },
        tooltip: {
          ...tooltipStyle(),
          filter: (it) => !it.dataset.$aux && it.raw != null,
          callbacks: {
            title: (it) => `สัปดาห์ที่ ${it[0].label} · ${weekLabel(o.be, +it[0].label)}`,
            label: (it) => ` ${it.dataset.label}: ${fmt(it.raw)}`,
            footer: (it) => { const w = +it[0].label; return w >= F.from ? `ช่วงคาดการณ์ ${fmt(F.lo[w])}–${fmt(F.hi[w])}${w <= W ? ' · ยังรายงานไม่ครบ' : ''}` : ''; },
          },
        },
      },
    },
    plugins: [bands],
  };
  let c = Chart.getChart(canvas);
  if (c) { live.delete(c); c.destroy(); }
  c = new Chart(canvas, cfg);
  c.$retheme = () => { c.data.datasets = build(); Object.assign(c.options.scales, baseScales('จำนวนผู้ป่วย')); };
  return track(c);
}

/** แท่งรายวัน/รายสัปดาห์ + เส้นค่าเฉลี่ยเคลื่อนที่ o: {labels, values, ma?, maLabel, inc?: index ที่เริ่มยังไม่ครบ, title?(i)} */
export function epiBars(canvas, o) {
  const build = () => {
    const ds = [{ type: 'bar', label: o.barLabel || 'ผู้ป่วย', data: o.values, order: 2,
      backgroundColor: o.values.map((_, i) => (o.inc != null && i >= o.inc ? css('--accent-line') : css('--series-this'))), borderRadius: 3, barPercentage: 0.92, categoryPercentage: 0.95 }];
    if (o.ma) ds.push({ type: 'line', label: o.maLabel || 'ค่าเฉลี่ย 7 วัน', data: o.ma, order: 1, borderColor: css('--series-last'), borderWidth: 2.2, pointRadius: 0, tension: 0.3 });
    if (o.med) ds.push({ type: 'line', label: o.medLabel || `ค่ามัธยฐาน ${D.nh} ปี`, data: o.med, order: 0, borderColor: css('--series-median'), borderDash: [6, 4], borderWidth: 2, pointRadius: 0, tension: 0.3 });
    return ds;
  };
  const sc = baseScales('จำนวนผู้ป่วย');
  sc.x.ticks.maxTicksLimit = 16;
  const cfg = {
    data: { labels: o.labels, datasets: build() },
    options: {
      interaction: { mode: 'index', intersect: false }, scales: sc,
      plugins: {
        legend: { display: false },
        tooltip: { ...tooltipStyle(), callbacks: { title: (it) => (o.title ? o.title(it[0].dataIndex) : it[0].label), label: (it) => ` ${it.dataset.label}: ${fmt(it.raw)}`,
          footer: (it) => (o.inc != null && it[0].dataIndex >= o.inc ? 'รายงานยังเข้าไม่ครบ' : '') } },
      },
    },
  };
  let c = Chart.getChart(canvas);
  if (c) { live.delete(c); c.destroy(); }
  c = new Chart(canvas, cfg);
  c.$retheme = () => { c.data.datasets = build(); Object.assign(c.options.scales, baseScales('จำนวนผู้ป่วย')); };
  return track(c);
}

/** กราฟวงกลม (โดนัท) o: {labels, values, colors (ชื่อตัวแปร CSS หรือสี), center?: [บรรทัดบน, บรรทัดล่าง], onClick?(i)} */
export function donutChart(canvas, o) {
  const col = () => o.colors.map((c) => (c.startsWith('--') ? css(c) : c));
  const tot = o.values.reduce((a, b) => a + b, 0) || 1;
  const center = {
    id: 'donutCenter',
    afterDraw(chart) {
      if (!o.center) return;
      const { ctx, chartArea: a } = chart;
      const x = (a.left + a.right) / 2, y = (a.top + a.bottom) / 2;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = css('--text');
      ctx.font = `700 17px ${FONT}`;
      ctx.fillText(o.center[0], x, y + 2);
      ctx.fillStyle = css('--text-3');
      ctx.font = `400 11.5px ${FONT}`;
      ctx.fillText(o.center[1] || '', x, y + 18);
      ctx.restore();
    },
  };
  const cfg = {
    type: 'doughnut',
    data: { labels: o.labels, datasets: [{ data: o.values, backgroundColor: col(), borderColor: css('--surface'), borderWidth: 2, hoverOffset: 6 }] },
    options: {
      cutout: '64%', animation: { duration: 300 },
      onClick: o.onClick ? (_e, els) => els.length && o.onClick(els[0].index) : undefined,
      onHover: (e, els) => { e.native.target.style.cursor = o.onClick && els.length ? 'pointer' : 'default'; },
      plugins: {
        legend: { display: false },
        tooltip: { ...tooltipStyle(), callbacks: { label: (it) => ` ${it.label}: ${fmt(it.raw)} ราย (${fmt1((it.raw / tot) * 100)}%)` } },
      },
    },
    plugins: [center],
  };
  let c = Chart.getChart(canvas);
  if (c) { live.delete(c); c.destroy(); }
  c = new Chart(canvas, cfg);
  c.$retheme = () => { c.data.datasets[0].backgroundColor = col(); c.data.datasets[0].borderColor = css('--surface'); };
  return track(c);
}

export { fmtRate, median };
