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

const YEAR = 365.25 * 86400000;
const years = (from, to) => (Date.parse(to) - Date.parse(from)) / YEAR;

/**
 * Adds up holdings in euros. `rates` holds the price of one unit of each other currency; holdings without one are left out.
 * Yearly returns need at least a year of history, because a few good weeks say little about a year.
 */
export function addUp(list, rates, today, yearlyReturn) {
  const rate = h => (h.currency === 'EUR' ? 1 : amount(rates[h.currency]));
  const counted = list.filter(h => rate(h) > 0).map(h => {
    const cost = (h.paid + h.fees) * rate(h), worth = (h.value + h.income) * rate(h), until = h.sold ? h.end : today;
    const time = h.date && until ? years(h.date, until) : NaN;
    return { ...h, cost, worth, gain: worth - cost, until, time, yearly: time >= 0.999 && cost > 0 ? yearlyReturn([[-cost, 0], [worth, time]]) : null };
  });
  const dated = counted.filter(h => h.time > 0), sum = (rows, pick) => rows.reduce((all, h) => all + pick(h), 0);
  const first = dated.reduce((min, h) => (h.date < min ? h.date : min), today), last = dated.reduce((max, h) => (h.until > max ? h.until : max), first);
  const flows = dated.flatMap(h => [[-h.cost, years(first, h.date)], [h.worth, years(first, h.until)]]);
  const group = key => Object.entries(counted.filter(h => !h.sold).reduce((all, h) => ({ ...all, [h[key]]: (all[h[key]] ?? 0) + h.value * rate(h) }), {})).sort((a, b) => b[1] - a[1]);
  return {
    rows: counted, missing: [...new Set(list.filter(h => !rate(h)).map(h => h.currency))],
    value: sum(counted.filter(h => !h.sold), h => h.value * rate(h)), cost: sum(counted, h => h.cost), worth: sum(counted, h => h.worth), income: sum(counted, h => h.income * rate(h)), fees: sum(counted, h => h.fees * rate(h)),
    yearly: flows.length && years(first, last) >= 0.999 ? yearlyReturn(flows) : null, byType: group('type'), byPlatform: group('platform'),
  };
}

/** A table for a spreadsheet. A leading = or @ would run as a formula there, so such text gets a quote mark first. */
export function toCsv(list) {
  const fields = ['name', 'type', 'platform', 'currency', 'date', 'paid', 'fees', 'income', 'value', 'sold', 'end', 'notes'];
  const cell = value => (typeof value === 'string' ? `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"` : String(value));
  return [fields.join(','), ...list.map(h => fields.map(name => cell(h[name])).join(','))].join('\r\n');
}

/** What was put in over `time` years: the first amount at once, the rest evenly month by month. */
export function paymentsIn({ initial, added, time }) {
  const months = Math.min(600, Math.max(1, Math.round(time * 12)));
  return [[-initial, 0], ...(added > 0 ? Array.from({ length: months }, (_, i) => [-added / months, (i + 0.5) / months * time]) : [])];
}
