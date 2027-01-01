import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkCountries, checkRates } from './check.mjs';

const read = file => JSON.parse(readFileSync(new URL(`../../public/site/data/${file}`, import.meta.url)));
const rates = read('rates.json');
const soon = new Date(`${rates.euribor['6m'].at(-1)[0]}-28`);

test('the published figures pass', () => {
  assert.deepEqual(checkRates(rates, soon), []);
  assert.deepEqual(checkCountries(read('countries.json')), []);
});
test('an old Euribor is refused', () => {
  assert.equal(checkRates(rates, new Date('2099-01-01')).length, 3);
});
test('an impossible rate is refused', () => {
  const bad = structuredClone(rates);
  bad.euribor['6m'].at(-1)[1] = 314;
  bad.mortgages.LT.value = NaN;
  assert.equal(checkRates(bad, soon).length, 2);
});
test('a missing country value is refused', () => {
  const bad = read('countries.json');
  bad[0].pension = null;
  assert.equal(checkCountries(bad).length, 1);
});
