// Everything the tools remember lives in this one browser entry.
const KEY = 'toolbox';
const SECTIONS = ['home', 'loans', 'retire', 'invest', 'options', 'debts', 'buy', 'ltHomes', 'ltBuy', 'ltSell', 'ltRent', 'ltShares', 'ltPay', 'ltJobless', 'ltChildcare', 'ltSick', 'ltStaff', 'ltReceive', 'ltPension', 'ltSelf', 'ltCar'];

/** Keeps only known sections holding plain values, so a damaged backup cannot break a page. */
export function clean(data) {
  const out = {};
  for (const section of SECTIONS) {
    const values = data?.[section];
    if (!values || typeof values !== 'object' || Array.isArray(values)) continue;
    out[section] = Object.fromEntries(Object.entries(values).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)));
  }
  return out;
}

function readAll() {
  try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch { return {}; }
}

export const load = section => readAll()[section] ?? {};

/** Returns false when the browser refuses to save, for example in some private windows. */
export function save(section, values) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [section]: values }));
    return true;
  } catch { return false; }
}

export const backup = () => JSON.stringify({ app: KEY, version: 1, data: readAll() }, null, 2);

/** Replaces everything saved with a backup. Throws when the text is not one. */
export function restore(text) {
  const file = JSON.parse(text);
  if (file?.app !== KEY || file.version !== 1) throw new Error('Not a backup from this site');
  localStorage.setItem(KEY, JSON.stringify(clean(file.data)));
}

export const erase = () => localStorage.removeItem(KEY);
