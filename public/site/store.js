import { cleanHolding, fromOld, OLD_KEY } from './holdings.js';

// Everything the tools remember lives in this one browser entry.
const KEY = 'toolbox', OLD_RETURN = 'roi-calculator-inputs';
const SECTIONS = ['home', 'loans', 'retire', 'invest', 'options', 'debts', 'buy', 'return', 'rates', 'ltHomes', 'ltBuy', 'ltSell', 'ltRent', 'ltShares', 'ltPay', 'ltJobless', 'ltChildcare', 'ltSick', 'ltStaff', 'ltReceive', 'ltPension', 'ltSelf', 'ltCar', 'ltOldAge', 'ltBaby', 'ltLeaving', 'contract'];

/** Keeps only known sections holding plain values, so a damaged backup cannot break a page. */
export function clean(data) {
  const out = {};
  for (const section of SECTIONS) {
    const values = data?.[section];
    if (!values || typeof values !== 'object' || Array.isArray(values)) continue;
    out[section] = Object.fromEntries(Object.entries(values).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)));
  }
  if (Array.isArray(data?.holdings)) out.holdings = data.holdings.map(cleanHolding).filter(Boolean);
  return out;
}

function readAll() {
  try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch { return {}; }
}

export const load = section => readAll()[section] ?? {};

const readOld = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };

/** The list of investments. Until this page saves one, it comes from the site's older tracker. */
export const loadHoldings = () => readAll().holdings ?? fromOld(readOld(OLD_KEY)) ?? [];
export const saveHoldings = list => save('holdings', list);

/** What was typed into the older return calculator, under today's names. */
export function oldReturn() {
  const old = readOld(OLD_RETURN), found = { initial: old?.initialInvestment, added: old?.additionalInvestments, final: old?.finalValue, length: old?.timeframe };
  return { ...Object.fromEntries(Object.entries(found).filter(([, v]) => Number.isFinite(v) && v >= 0)), ...(['days', 'months', 'years'].includes(old?.timeframeUnit) ? { unit: old.timeframeUnit } : {}) };
}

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

/** What is filled in a contract's blanks. It can be private, so it only lasts as long as the tab. */
export const BLANKS_KEY = 'contract-blanks';

export const erase = () => {
  [KEY, OLD_KEY, OLD_RETURN, 'config-platforms'].forEach(key => localStorage.removeItem(key));
  try { sessionStorage.removeItem(BLANKS_KEY); } catch { /* Nothing could have been kept there. */ }
};
