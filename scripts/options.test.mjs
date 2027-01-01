import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openFinance } from '../public/site/finance.js';
import { CHOICES, openOptions } from '../public/site/options-rules.js';

const finance = await openFinance(new Uint8Array(readFileSync(new URL('../public/site/wasm/finance.wasm', import.meta.url))));
const { profits, outcome } = openOptions(finance), profit = (v, at, years = 0) => profits(v, [at], years * 365)[0];
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const plan = values => ({ choice: 'call', spot: 100, strike: 105, premium: 3, days: 90, contracts: 1, size: 100, swing: 30, rate: 2, fees: 0, ...values });

// Hull, "Options, Futures, and Other Derivatives".
test('fair prices and the swing behind a price match the textbook', () => {
  const quote = { spot: 42, strike: 40, years: 0.5, swing: 20, rate: 10 };
  near(finance.option({ ...quote, put: false }).price, 4.76, 0.005); near(finance.option({ ...quote, put: true }).price, 0.81, 0.005);
  near(finance.impliedSwing({ spot: 21, strike: 20, years: 0.25, rate: 10, put: false, price: 1.875 }), 23.5, 0.1);
  assert.equal(finance.impliedSwing({ spot: 21, strike: 20, years: 0.25, rate: 10, put: false, price: 0.5 }), null);
  assert.equal(finance.option({ ...quote, spot: 0, put: false }), null);
});

test('each choice: most you can lose, most you can gain, and where it breaks even', () => {
  const ask = values => { const o = outcome(plan(values)); return [o.worst, o.most, o.even]; };
  assert.deepEqual(ask({}), [-300, Infinity, 108]);
  assert.deepEqual(ask({ choice: 'put', strike: 95 }), [-300, 9200, 92]);
  assert.deepEqual(ask({ choice: 'protect', strike: 95 }), [-800, Infinity, 103]);
  assert.deepEqual(ask({ choice: 'covered' }), [-9700, 800, 97]);
  assert.deepEqual(ask({ choice: 'cashPut', strike: 95 }), [-9200, 300, 92]);
  near(outcome(plan({ fees: 10 })).even, 108.1);
});

test('profit at the break-even price is zero, and the chances add up', () => {
  for (const choice of Object.keys(CHOICES)) {
    const v = plan({ choice, fees: 7, strike: CHOICES[choice].put ? 95 : 105 }), { even, chance } = outcome(v);
    near(profit(v, even), 0, 1e-6);
    assert.ok(chance > 0 && chance < 1, choice);
  }
  const bought = outcome(plan({ choice: 'put', strike: 95 })), sold = outcome(plan({ choice: 'cashPut', strike: 95 }));
  near(bought.chance + sold.chance, 1, 1e-9);
});

test('a plan that cannot win, or cannot lose, has no break-even price', () => {
  const hopeless = outcome(plan({ choice: 'put', strike: 5, premium: 6 }));
  assert.equal(hopeless.even, null); assert.equal(hopeless.chance, 0);
  const sure = outcome(plan({ choice: 'protect', strike: 120, premium: 3 }));
  assert.equal(sure.even, null); assert.equal(sure.chance, 1);
});

test('before the last day an option still has the value of its time', () => {
  const v = plan({ strike: 100 });
  assert.ok(profit(v, 100, 0.2) > profit(v, 100, 0.1) && profit(v, 100, 0.1) > profit(v, 100));
  near(outcome(plan({ choice: 'cashPut', strike: 95 })).needed, 9200);
  near(outcome(plan({ choice: 'covered' })).needed, 9700);
});
