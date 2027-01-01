import { drawOnce } from './motion.js';
import { el, svg } from './ui.js';

function ticks(low, high) {
  if (high === low) high = low + 1;
  const rough = (high - low) / 4, power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find(n => n * power >= rough) * power;
  const out = [];
  for (let i = Math.floor(low / step); i * step < high + step; i++) out.push(i * step);
  return out;
}

/**
 * Draws lines over a shared x axis, with a tooltip and a table.
 * `series` is [{ name, slot, values }], `band` an optional { name, low, high }, `labels` the x values.
 * With `stacked`, the series are drawn as bars on top of each other.
 */
export function lineChart(target, { title, labels, series, band, formatX, formatY, xTicks, xTitle, stacked = false }) {
  const W = Math.max(target.clientWidth, 280), H = Math.min(320, Math.max(220, W * 0.5)), M = { l: 0, r: 14, t: 12, b: 30 };
  const sums = stacked ? labels.map((_, i) => series.reduce((sum, s) => sum + s.values[i], 0)) : [];
  const all = [...sums, ...series.flatMap(s => s.values), ...(band ? [...band.low, ...band.high] : [])].filter(Number.isFinite);
  const yTicks = ticks(Math.min(0, ...all), Math.max(...all));
  M.l = Math.max(...yTicks.map(t => formatY(t).length)) * 7.5 + 20;
  const [y0, y1] = [yTicks[0], yTicks.at(-1)], last = labels.length - 1;
  const slot = (W - M.l - M.r) / labels.length;
  const x = i => (stacked ? M.l + (i + 0.5) * slot : M.l + (i / Math.max(last, 1)) * (W - M.l - M.r));
  const y = v => M.t + (1 - (v - y0) / (y1 - y0)) * (H - M.t - M.b);
  const points = values => values.map((v, i) => [i, v]).filter(([, v]) => Number.isFinite(v)).map(([i, v]) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${title}. The table below has every value.` });
  for (const t of yTicks) {
    root.append(svg('line', { x1: M.l, x2: W - M.r, y1: y(t), y2: y(t), class: t === 0 ? 'axis' : 'grid' }),
      svg('text', { x: M.l - 8, y: y(t) + 4, 'text-anchor': 'end' }, formatY(t)));
  }
  const room = Math.max(1, Math.floor((W - M.l - M.r) / 64));
  const every = Math.ceil(xTicks.length / room);
  xTicks.filter((_, n) => n % every === 0).forEach(i => root.append(svg('text', { x: x(i), y: H - 8, 'text-anchor': i === last && !stacked ? 'end' : 'middle' }, formatX(labels[i]))));
  if (band) root.append(svg('polygon', { points: [...points(band.high), ...points(band.low).reverse()].join(' '), class: 'band' }));
  if (stacked) {
    const wide = Math.min(28, Math.max(1.5, slot - 2)), base = labels.map(() => 0);
    for (const s of series) s.values.forEach((v, i) => {
      const bottom = y(base[i]), top = y(base[i] + v);
      base[i] += v;
      root.append(svg('rect', { class: `bar-part s${s.slot}`, style: `--i: ${i}`, x: x(i) - wide / 2, width: wide, y: top, height: Math.max(0, bottom - top - (s === series[0] ? 0 : 1.5)) }));
    });
  } else for (const s of series) root.append(svg('polyline', { points: points(s.values).join(' '), class: `line s${s.slot}`, pathLength: 1 }));

  const cursor = svg('line', { y1: M.t, y2: H - M.b, class: 'cursor', visibility: 'hidden' });
  const dots = series.map(s => svg('circle', { r: 4, class: `dot s${s.slot}`, visibility: 'hidden' }));
  root.append(cursor, ...dots);
  const tip = el('div', { class: 'tip', hidden: true });
  const show = i => {
    cursor.setAttribute('visibility', 'visible'); cursor.setAttribute('x1', x(i)); cursor.setAttribute('x2', x(i));
    series.forEach((s, n) => {
      const on = !stacked && Number.isFinite(s.values[i]);
      dots[n].setAttribute('visibility', on ? 'visible' : 'hidden');
      if (on) { dots[n].setAttribute('cx', x(i)); dots[n].setAttribute('cy', y(s.values[i])); }
    });
    tip.replaceChildren(el('strong', {}, `${xTitle} ${formatX(labels[i])}`.trim()),
      ...series.map(s => el('span', {}, el('i', { class: `key s${s.slot}` }), `${s.name}: ${Number.isFinite(s.values[i]) ? formatY(s.values[i]) : 'paid off'}`)),
      ...(band ? [el('span', {}, el('i', { class: 'key area' }), `${band.name}: ${formatY(band.low[i])} to ${formatY(band.high[i])}`)] : []));
    tip.hidden = false;
    const left = (x(i) / W) * target.clientWidth;
    tip.style.left = `${Math.min(Math.max(left - tip.offsetWidth / 2, 0), target.clientWidth - tip.offsetWidth)}px`;
  };
  const hide = () => { tip.hidden = true; for (const n of [cursor, ...dots]) n.setAttribute('visibility', 'hidden'); };
  root.addEventListener('pointermove', event => {
    const box = root.getBoundingClientRect();
    const part = ((event.clientX - box.left) / box.width * W - M.l) / (W - M.l - M.r);
    const at = stacked ? part * labels.length - 0.5 : part * last;
    show(Math.min(last, Math.max(0, Math.round(at))));
  });
  root.addEventListener('pointerleave', hide);

  const several = series.length + (band ? 1 : 0) > 1;
  const legend = several ? el('div', { class: 'legend' },
    ...series.map(s => el('span', {}, el('i', { class: `key s${s.slot}` }), s.name)),
    ...(band ? [el('span', {}, el('i', { class: 'key area' }), band.name)] : [])) : '';
  const open = target.querySelector('details')?.open;
  const table = el('details', { open }, el('summary', {}, 'Show as a table'), el('div', { class: 'scroll' }, el('table', {},
    el('thead', {}, el('tr', {}, el('th', {}, xTitle || 'Date'), ...series.map(s => el('th', {}, s.name)), ...(band ? [el('th', {}, 'Bad luck'), el('th', {}, 'Good luck')] : []))),
    el('tbody', {}, ...xTicks.map(i => el('tr', {}, el('th', { scope: 'row' }, formatX(labels[i])),
      ...series.map(s => el('td', {}, Number.isFinite(s.values[i]) ? formatY(s.values[i]) : 'paid off')),
      ...(band ? [el('td', {}, formatY(band.low[i])), el('td', {}, formatY(band.high[i]))] : [])))))));
  target.replaceChildren(legend, el('div', { class: 'plot' }, root, tip), table);
  drawOnce(target);
}

/** Redraws when the width changes. */
export function onResize(target, draw) {
  let width = target.clientWidth;
  new ResizeObserver(() => { if (target.clientWidth !== width) { width = target.clientWidth; draw(); } }).observe(target);
}
