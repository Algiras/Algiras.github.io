import { el } from './ui.js';

const ID = 'G-6G7EBCDPQW';
// The older pages use the same two entries, so one answer counts everywhere.
const CONSENT = 'site-analytics-consent', ASKED = 'site_cookie_consent_shown';

function choice() {
  try { return localStorage.getItem(CONSENT); } catch { return null; }
}
function remember(allowed) {
  try { localStorage.setItem(CONSENT, String(allowed)); localStorage.setItem(ASKED, 'true'); } catch { /* The answer then lasts until the page closes. */ }
}

// Pages in a folder share this file, so the address starts from it.
const PRIVACY = new URL('../privacy.html', import.meta.url).href;

let started = false;
function gtag() { window.dataLayer.push(arguments); }

function start() {
  // Copies on other addresses, such as a local preview, are not visits.
  if (started || location.hostname !== 'algiras.github.io') return;
  started = true;
  window.dataLayer = window.dataLayer ?? [];
  gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  // A shared link can hold numbers after the #, so Google only gets the address before it.
  gtag('set', { page_location: location.origin + location.pathname, allow_google_signals: false });
  gtag('js', new Date());
  gtag('config', ID);
  document.head.append(el('script', { src: `https://www.googletagmanager.com/gtag/js?id=${ID}`, async: true }));
}

/** Counts that something was used. Never pass anything the visitor typed. */
export const track = (name, details) => { if (started) gtag('event', name, details); };

function forget() {
  for (const cookie of document.cookie.split('; ')) {
    const name = cookie.split('=')[0];
    if (name.startsWith('_ga')) for (const domain of ['', `; domain=${location.hostname}`]) document.cookie = `${name}=; max-age=0; path=/${domain}`;
  }
}

function ask() {
  document.querySelector('.consent')?.remove();
  const answer = allowed => {
    const before = started;
    remember(allowed);
    banner.remove();
    if (allowed) start();
    else { forget(); if (before) location.reload(); }
  };
  const banner = el('section', { class: 'consent', 'aria-label': 'Cookies and advice' },
    el('p', {}, el('b', {}, 'Estimates, not advice. '), 'The calculators do not replace financial, tax or legal advice. Your numbers stay in this browser.'),
    el('p', {}, 'May Google Analytics use cookies to count visits? It never gets the numbers you enter. ', el('a', { href: PRIVACY }, 'Privacy and terms')),
    el('div', { class: 'row' },
      el('button', { type: 'button', onclick: () => answer(true) }, 'Allow'),
      el('button', { type: 'button', onclick: () => answer(false) }, 'Don’t allow')));
  document.body.append(banner);
  return banner;
}

/** Starts Analytics if the visitor agreed earlier, and asks if they never answered. */
export function analytics() {
  const saved = choice();
  if (saved === 'true') start();
  else if (saved !== 'false') ask();
  document.getElementById('cookies')?.addEventListener('click', () => ask().querySelector('button').focus());
}
