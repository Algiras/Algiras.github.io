import { drawOnce } from './motion.js';
import { el, svg } from './ui.js';

/** A table whose cells are shaded by value. With `diverging`, above zero is blue and below is orange. */
export function heatGrid(target, { corner, rows, columns, value, format, rowName = String, columnName = String, isNow = () => false, diverging = false }) {
  const grid = rows.map(r => columns.map(c => value(r, c)));
  const all = grid.flat().filter(Number.isFinite), low = Math.min(...all), high = Math.max(...all);
  const most = Math.max(Math.abs(low), Math.abs(high)) || 1;
  const shade = v => {
    const part = diverging ? Math.abs(v) / most : (v - low) / (high - low || 1);
    return `background: color-mix(in srgb, var(--${diverging && v < 0 ? 's2' : 's1'}) ${Math.round(5 + part * 43)}%, var(--surface))`;
  };
  target.replaceChildren(el('div', { class: 'scroll' }, el('table', { class: 'heat' },
    el('thead', {}, el('tr', {}, el('th', {}, corner), ...columns.map(c => el('th', { scope: 'col' }, columnName(c))))),
    el('tbody', {}, ...rows.map((r, i) => el('tr', {}, el('th', { scope: 'row' }, rowName(r)),
      ...columns.map((c, j) => el('td', { style: `${shade(grid[i][j])}; --i: ${i + j}`, class: isNow(r, c) ? 'now' : null }, format(grid[i][j])))))))));
  drawOnce(target);
}

/** Labelled bars. `rows` is [{ name, value, text, on }]. */
export function barList(target, rows) {
  const most = Math.max(...rows.map(r => r.value), 0) || 1;
  const old = target.children;
  const fill = (node, r) => {
    node.classList.toggle('on', Boolean(r.on));
    node.children[0].textContent = r.name;
    node.children[1].firstChild.style.width = `${Math.max(r.value / most * 100, 0.5)}%`;
    node.children[2].textContent = r.text;
  };
  if (old.length !== rows.length) target.replaceChildren(...rows.map(() => el('li', {}, el('span'), el('span', { class: 'track' }, el('i')), el('b'))));
  rows.forEach((r, i) => fill(target.children[i], r));
  target.classList.add('bars');
}

/** A small chart without axes, for a card. Every list of values shares one scale. */
export function spark(target, { lines = [], stack, band }) {
  const W = 240, H = 84;
  const all = [0, ...lines.flat(), ...(stack ? stack[0].map((_, i) => stack.reduce((sum, s) => sum + s[i], 0)) : []), ...(band ? band[1] : [])];
  const top = Math.max(...all) * 1.06, low = Math.min(...all);
  const y = v => H - ((v - low) / (top - low)) * H;
  const points = values => values.map((v, i) => `${(i / (values.length - 1) * W).toFixed(1)},${y(v).toFixed(1)}`);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  if (band) root.append(svg('polygon', { class: 'band', points: [...points(band[1]), ...points(band[0]).reverse()].join(' ') }));
  if (stack) {
    const n = stack[0].length, step = W / n;
    for (let i = 0; i < n; i++) {
      let base = 0;
      stack.forEach((s, k) => {
        root.append(svg('rect', { class: `bar-part s${k + 1}`, style: `--i: ${i}`, x: i * step + 1, width: step - 2, y: y(base + s[i]), height: Math.max(0, y(base) - y(base + s[i])) }));
        base += s[i];
      });
    }
  }
  lines.forEach((values, k) => root.append(svg('polyline', { class: `line s${k + 1}`, pathLength: 1, points: points(values).join(' '), 'vector-effect': 'non-scaling-stroke' })));
  target.replaceChildren(root);
  drawOnce(target);
}
