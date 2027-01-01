import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openFinance } from '../public/site/finance.js';
import { addUp, cleanHolding, fromOld, paymentsIn, toCsv } from '../public/site/holdings.js';

const saved = new Map();
globalThis.localStorage = { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k) };
const store = await import('../public/site/store.js');
const { yearlyReturn } = await openFinance(new Uint8Array(readFileSync(new URL('../public/site/wasm/finance.wasm', import.meta.url))));
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const old = { id: 'x1', type: 'Stock', platform: { id: 'seb', name: 'SEB' }, assetName: 'Ignitis', purchaseDate: '2025-01-01T10:00:00.000Z', purchasePrice: 20, currentValue: 2500, quantity: 100, currency: 'EUR', status: 'Active', fees: 10, dividends: 90, tags: [], notes: 'long' };
const sample = { ...old, id: '3', assetName: 'Apple Inc.', currentValue: 780 };
const holding = values => cleanHolding({ name: 'A', type: 'Stock', currency: 'EUR', date: '2025-01-01', paid: 1000, fees: 0, income: 0, value: 1000, ...values });

test('the older tracker: its saved list, its file, and its samples', () => {
  const [h] = fromOld([old, sample]);
  assert.equal(fromOld([old, sample]).length, 1);
  assert.deepEqual([h.name, h.platform, h.paid, h.fees, h.income, h.value, h.date, h.sold], ['Ignitis', 'SEB', 2000, 10, 90, 2500, '2025-01-01', false]);
  assert.equal(fromOld({ version: '1.0', investments: [{ ...old, platform: 'seb' }], platforms: [{ id: 'seb', name: 'SEB bankas' }] })[0].platform, 'SEB bankas');
  for (const other of [null, 'x', {}, [1], [{ a: 1 }]]) assert.equal(fromOld(other), null);
});

test('the list is kept, backed up and erased with everything else', () => {
  saved.set('investment-tracker-data', JSON.stringify([old]));
  saved.set('roi-calculator-inputs', JSON.stringify({ initialInvestment: 500, finalValue: 700, additionalInvestments: 0, timeframe: 8, timeframeUnit: 'months', calculationType: 'x' }));
  assert.equal(store.loadHoldings()[0].name, 'Ignitis');
  assert.deepEqual(store.oldReturn(), { initial: 500, added: 0, final: 700, length: 8, unit: 'months' });
  store.saveHoldings([]);
  assert.deepEqual(store.loadHoldings(), []);
  store.saveHoldings([holding({ name: 'B' }), { name: '' }, 5]);
  store.save('loans', { price: 1 });
  const file = store.backup();
  store.erase();
  assert.equal(saved.size, 0);
  assert.deepEqual(store.oldReturn(), {});
  store.restore(file);
  assert.deepEqual(store.loadHoldings().map(h => h.name), ['B']);
});

test('adding up: currencies, sold holdings and the return a year', () => {
  const list = [holding({ value: 1210 }), holding({ name: 'B', currency: 'USD', paid: 100, value: 100 }), holding({ name: 'C', sold: true, end: '2026-01-01', value: 1500 })];
  const t = addUp(list, { USD: 0.5 }, '2027-01-01', yearlyReturn);
  near(t.value, 1260); near(t.cost, 2050); near(t.worth, 2760);
  near(t.rows[0].yearly, 10, 0.05); near(t.rows[2].yearly, 50, 0.1);
  assert.deepEqual(addUp(list, {}, '2027-01-01', yearlyReturn).missing, ['USD']);
  assert.equal(addUp([holding({ date: '2026-12-01', value: 1100 })], {}, '2027-01-01', yearlyReturn).yearly, null);
  near(addUp([holding({ value: 1210 }), holding({ value: 1210 })], {}, '2027-01-01', yearlyReturn).yearly, 10, 0.05);
});

test('a return with money added along the way', () => {
  near(yearlyReturn([...paymentsIn({ initial: 12000, added: 0, time: 2 }), [15000, 2]]), 11.803, 0.001);
  assert.ok(yearlyReturn([...paymentsIn({ initial: 10000, added: 2000, time: 2 }), [15000, 2]]) > 11.803);
  near(paymentsIn({ initial: 1, added: 120, time: 1 }).reduce((sum, [amount]) => sum + amount, 0), -121);
  assert.equal(yearlyReturn([[-100, 0], [150, 0]]), null);
});

test('a spreadsheet never gets a formula from a name', () => {
  assert.match(toCsv([holding({ name: '=1+1', notes: 'say "hi"' })]), /"'=1\+1".*"say ""hi"""/);
});
