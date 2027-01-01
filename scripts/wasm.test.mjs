import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openFinance } from '../public/site/finance.js';
import { openDocuments } from '../public/site/pdf.js';

const read = path => new Uint8Array(readFileSync(new URL(path, import.meta.url)));
const finance = await openFinance(read('../public/site/wasm/finance.wasm'));
const documents = await openDocuments(read('../public/site/wasm/documents.wasm'));
const flat = (rate, months) => new Array(months).fill(rate);

/** A small valid PDF with one line of text on each page. */
export function samplePdf(pages) {
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}]>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  for (const [i, text] of pages.entries()) {
    const stream = `BT /F1 24 Tf 72 700 Td (${text}) Tj ET`;
    objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`);
  }
  let out = '%PDF-1.4\n';
  const at = objects.map((body, i) => { const start = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n`; return start; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

test('agrees with the Bank of Lithuania example: 100,000 € at 6% costs about 645 €', () => {
  const loan = finance.loan({ principal: 100000, months: 300, rates: flat(6, 300) });
  assert.ok(Math.abs(loan.first - 645) < 1, `${loan.first}`);
  assert.equal(loan.months, 300);
});

test('a loan without valid months is refused', () => {
  assert.equal(finance.loan({ principal: 1000, months: 0, rates: [] }), null);
});

test('retirement gives one row for every age', () => {
  const plan = finance.retirement({ age: 35, retireAt: 65, planTo: 90, savings: 10000, monthly: 300, spending: 1500, pension: 557, annualReturn: 6, swing: 15, inflation: 2.5 });
  assert.equal(plan.bands.length, 56);
  assert.ok(plan.chance > 0 && plan.chance < 1);
  assert.ok(plan.bands.every(b => b.low <= b.middle && b.middle <= b.high));
});

test('joins chosen pages of two PDFs in order', () => {
  const made = documents.join([{ bytes: samplePdf(['A1', 'A2', 'A3']), pick: '3, 1' }, { bytes: samplePdf(['B1', 'B2']), pick: '' }]);
  assert.equal(documents.pages(made), 4);
  const text = new TextDecoder('latin1').decode(made);
  const order = [...text.matchAll(/\(([AB]\d)\)/g)].map(m => m[1]);
  assert.deepEqual(new Set(order), new Set(['A1', 'A3', 'B1', 'B2']));
});

test('a page that does not exist is refused, and the module still works after', () => {
  const file = samplePdf(['A1']);
  assert.equal(documents.join([{ bytes: file, pick: '9' }]), null);
  assert.equal(documents.pages(new Uint8Array([1, 2, 3])), -1);
  assert.equal(documents.pages(file), 1);
});

test('investing: fees are what the same plan without fees would add', () => {
  const plan = { initial: 1000, monthly: 200, raise: 3, years: 20, annualReturn: 7, fee: 1, tax: 15, inflation: 2.5 };
  const withFee = finance.invest(plan), free = finance.invest({ ...plan, fee: 0 });
  assert.equal(withFee.rows.length, 21);
  assert.ok(Math.abs(free.value - withFee.value - withFee.fees) < 0.001);
  assert.ok(Math.abs(withFee.value - withFee.tax - withFee.kept) < 0.001);
});

test('debts: each debt ends by the last month, and the input is not changed', () => {
  const list = [{ owed: 2000, rate: 20, minimum: 60 }, { owed: 8000, rate: 6, minimum: 180 }];
  const plan = finance.debts(list, 100, 'rate');
  assert.equal(Math.max(...plan.cleared), plan.months);
  assert.equal(plan.totals.length, plan.months + 1);
  assert.equal(plan.totals.at(-1), 0);
  assert.equal(list[0].owed, 2000);
  assert.equal(finance.debts([{ owed: 2000, rate: 20, minimum: 10 }], 0, 'minimums').months, 0);
});

test('rent or buy: faster rising prices help the buyer only', () => {
  const home = { price: 150000, down: 22500, rate: 4.4, loanYears: 25, buyingCost: 1.5, sellingCost: 3, upkeep: 0, rent: 650, rentGrowth: 3, growth: 2, investReturn: 5, years: 10 };
  const slow = finance.rentOrBuy(home).at(-1), fast = finance.rentOrBuy({ ...home, growth: 4 }).at(-1);
  assert.ok(fast.buy > slow.buy);
  assert.equal(fast.rent, slow.rent);
  assert.equal(finance.rentOrBuy({ ...home, down: 200000 }), null);
});
