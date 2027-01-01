import { openSums } from './sums.js';

/** What someone owns: reading it safely, including from the site's older tracker, and adding it up. */
export const TYPES = { Stock: 'Shares', Fund: 'Funds', Bond: 'Bonds', P2P: 'Lending platforms', Lending: 'Direct loans', RealEstate: 'Property', Crypto: 'Crypto', CFD: 'CFDs', Alternative: 'Other' };
export const CURRENCIES = ['EUR', 'USD', 'GBP', 'PLN', 'SEK', 'NOK', 'CHF', 'BTC', 'ETH'];
export const OLD_KEY = 'investment-tracker-data';

const day = value => {
  const date = new Date(value ?? NaN);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};
const amount = value => (Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0);
const words = (value, most) => (typeof value === 'string' ? value.slice(0, most) : '');

/** A holding with every field in its right form, or null. */
export function cleanHolding(h) {
  if (!h || typeof h !== 'object' || !words(h.name, 80).trim()) return null;
  return {
    id: words(String(h.id ?? ''), 60) || Math.random().toString(36).slice(2), name: words(h.name, 80).trim(), type: h.type in TYPES ? h.type : 'Alternative', platform: words(h.platform, 60).trim(),
    currency: CURRENCIES.includes(h.currency) ? h.currency : 'EUR', date: day(h.date), paid: amount(h.paid), fees: amount(h.fees), income: amount(h.income), value: amount(h.value),
    sold: h.sold === true, end: h.sold === true ? day(h.end) : '', notes: words(h.notes, 500),
  };
}

// The old tracker filled itself with these, so they are nobody's own.
const SAMPLES = { 1: ['Business Loan Portfolio', 1150], 2: ['SWED Technology Fund', 2340], 3: ['Apple Inc.', 780] };

/** Reads the older tracker's list, or the file it exported. Returns null when it is something else. */
export function fromOld(data) {
  const list = Array.isArray(data) ? data : data?.investments;
  if (!Array.isArray(list) || list.some(h => typeof h?.assetName !== 'string')) return null;
  const named = Object.fromEntries((Array.isArray(data.platforms) ? data.platforms : []).map(p => [p?.id, p?.name]));
  return list.filter(h => !(SAMPLES[h.id]?.[0] === h.assetName && SAMPLES[h.id][1] === h.currentValue)).map(h => cleanHolding({
    id: h.id, name: h.assetName, type: h.type, platform: typeof h.platform === 'string' ? named[h.platform] ?? h.platform : h.platform?.name, currency: h.currency,
    date: h.purchaseDate, paid: h.purchasePrice * h.quantity, fees: h.fees, income: h.dividends, value: h.currentValue, sold: h.status === 'Sold' || h.status === 'Closed', notes: h.notes,
  })).filter(Boolean);
}

const dayNumber = date => Date.parse(date) / 86400000;

/**
 * Adds up holdings in euros. `rates` holds the price of one unit of each other currency; holdings without one are left out.
 * Yearly returns need at least a year of history, because a few good weeks say little about a year.
 */
export function addUp(list, rates, today, finance) {
  const rate = h => (h.currency === 'EUR' ? 1 : amount(rates[h.currency]));
  const out = finance.sums('addHoldings', [...list.flatMap(h => {
    const until = h.sold ? h.end : today, dated = Boolean(h.date && until);
    return [h.paid, h.fees, h.value, h.income, rate(h), h.sold, dated, dated ? dayNumber(h.date) : 0, dated ? dayNumber(until) : 0];
  }), dayNumber(today)], 9 + list.length * 6);
  const [value, cost, worth, income, fees, gain, part, found, yearly] = out;
  const rows = list.map((h, i) => {
    const [paid, now, more, known, year, held] = out.slice(9 + i * 6);
    return { ...h, cost: paid, worth: now, gain: more, yearly: known ? year : null, held };
  }).filter(h => rate(h) > 0);
  const { groups } = openSums(finance), by = key => groups(rows.filter(h => !h.sold).map(h => [h[key], h.held]));
  return {
    rows, missing: [...new Set(list.filter(h => !rate(h)).map(h => h.currency))],
    value, cost, worth, income, fees, gain, part, yearly: found ? yearly : null, byType: by('type'), byPlatform: by('platform'),
  };
}

/** A table for a spreadsheet. A leading = or @ would run as a formula there, so such text gets a quote mark first. */
export function toCsv(list) {
  const fields = ['name', 'type', 'platform', 'currency', 'date', 'paid', 'fees', 'income', 'value', 'sold', 'end', 'notes'];
  const cell = value => (typeof value === 'string' ? `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"` : String(value));
  return [fields.join(','), ...list.map(h => fields.map(name => cell(h[name])).join(','))].join('\r\n');
}
