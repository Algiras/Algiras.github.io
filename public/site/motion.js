import { el } from './ui.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const wantsMotion = () => !calm.matches;

/** Rolls a figure to a new value. Screen readers hear only the final text. */
export function roll(node, value, format) {
  const from = node.rolledValue ?? 0;
  node.rolledValue = value;
  cancelAnimationFrame(node.rolling);
  clearTimeout(node.rollEnd);
  const shown = el('span', { 'aria-hidden': 'true' }, format(wantsMotion() ? from : value));
  node.replaceChildren(shown, el('span', { class: 'sr-only' }, format(value)));
  if (!wantsMotion() || from === value) { shown.textContent = format(value); return; }
  const start = performance.now(), length = 600;
  const step = now => {
    const t = Math.min(1, Math.max(0, (now - start) / length));
    shown.textContent = format(from + (value - from) * (1 - (1 - t) ** 4));
    if (t < 1) node.rolling = requestAnimationFrame(step);
  };
  node.rolling = requestAnimationFrame(step);
  // Frames stop in a hidden tab, so the right number must not depend on them.
  node.rollEnd = setTimeout(() => { cancelAnimationFrame(node.rolling); shown.textContent = format(value); }, length + 100);
}

/** Lets a chart draw itself the first time it is scrolled into view. */
export function drawOnce(node) {
  if (!wantsMotion() || node.watched) return;
  node.watched = true;
  const watcher = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    watcher.disconnect();
    node.classList.add('draw');
    setTimeout(() => node.classList.remove('draw'), 1600);
  }, { threshold: 0.35 });
  watcher.observe(node);
}

/** Changes the page with things sliding to their new places, where the browser can. */
export function slide(change) {
  if (wantsMotion() && document.startViewTransition) document.startViewTransition(change);
  else change();
}
