import { track } from './analytics.js';
import { el } from './ui.js';

/** Numbers go after the #, which browsers do not send to the server. */
export const shareLink = (page, values) => (values ? `${page}#${new URLSearchParams(values)}` : page);

/** The numbers in an opened link, or null. Pages with several calculators name theirs first: #homes?main=1 */
export function sharedValues(hash, topic) {
  const start = topic ? `#${topic}?` : '#';
  if (!hash.startsWith(start)) return null;
  return Object.fromEntries([...new URLSearchParams(hash.slice(start.length))].map(([name, value]) => [name, value === 'true' ? true : value]));
}

const NETWORKS = {
  Facebook: url => `https://www.facebook.com/sharer/sharer.php?u=${url}`,
  LinkedIn: url => `https://www.linkedin.com/sharing/share-offsite/?url=${url}`,
  X: (url, title) => `https://x.com/intent/post?url=${url}&text=${title}`,
  WhatsApp: (url, title) => `https://wa.me/?text=${title}%20${url}`,
  Telegram: (url, title) => `https://t.me/share/url?url=${url}&text=${title}`,
  Email: (url, title) => `mailto:?subject=${title}&body=${url}`,
};

/** The Share menu of one calculator. Returns a function that takes its newest numbers. */
export function shareMenu(form) {
  const topic = form.closest('.topic'), facts = (topic ?? document).querySelector('.results .facts');
  if (!facts) return () => {};
  const title = (topic ?? document).querySelector('h1, h2').textContent;
  const page = new URL(topic ? `share/${topic.id}.html` : location.pathname, location.href).href;
  let values = null;
  const withNumbers = el('input', { type: 'checkbox', onchange: () => refresh() });
  const address = el('input', { type: 'text', readonly: true, 'aria-label': 'Link', onfocus: () => address.select() });
  const status = el('span', { role: 'status' });
  const sent = method => track('share', { method, content_type: 'calculator', item_id: topic?.id ?? location.pathname.split('/').pop() });
  // Buttons, not links: Analytics records the address of every outside link that is clicked, and these can hold numbers.
  const networks = Object.entries(NETWORKS).map(([name, to]) => el('button', { type: 'button', onclick: () => {
    sent(name);
    const url = to(encodeURIComponent(address.value), encodeURIComponent(title));
    if (url.startsWith('mailto:')) location.href = url; else open(url, '_blank', 'noopener,noreferrer');
  } }, name));
  const copy = el('button', { type: 'button', class: 'main', onclick: async () => {
    sent('Link');
    try { await navigator.clipboard.writeText(address.value); status.textContent = 'Copied.'; }
    catch { address.select(); status.textContent = 'Press Ctrl+C or ⌘C to copy.'; }
  } }, 'Copy link');
  const device = navigator.share && el('button', { type: 'button', onclick: () => { sent('Device'); navigator.share({ title, url: address.value }).catch(() => {}); } }, 'More apps');

  function refresh() {
    address.value = shareLink(page, withNumbers.checked ? values : null);
    status.textContent = '';
  }
  refresh();
  facts.after(el('details', { class: 'share' },
    el('summary', { class: 'button' }, 'Share'),
    el('label', { class: 'check' }, withNumbers, 'Include my numbers. Anyone with the link can see them.'),
    el('div', { class: 'copy' }, address, copy),
    el('div', { class: 'row' }, ...networks, ...(device ? [device] : []), status)));
  return next => { values = next; refresh(); };
}
