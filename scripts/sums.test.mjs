import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openFinance } from '../public/site/finance.js';
import { openDocuments } from '../public/site/pdf.js';
import { openSums } from '../public/site/sums.js';

const finance = await openFinance(new Uint8Array(readFileSync(new URL('../public/site/wasm/finance.wasm', import.meta.url))));
const sums = openSums(finance);
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const loan = (principal, months, rate) => finance.loan({ principal, months, rates: new Array(months).fill(rate) });

test('the limits of the Bank of Lithuania: half of income, tested at 6%, and 10%, 15% or 30% of your own money', () => {
  const ask = values => sums.lendingLimit({ price: 150000, down: 22500, income: 2500, debts: 0, months: 300, rate: 4, home: 'first', ...values });
  const limit = ask({});
  assert.deepEqual([limit.testRate, limit.room, limit.needed, limit.enoughIncome, limit.enoughDown], [6, 1250, 15000, true, true]);
  near(loan(limit.byIncome, 300, 6).first, 1250);
  assert.equal(ask({ rate: 7 }).testRate, 7);
  assert.deepEqual(['owned', 'half', 'another'].map(home => ask({ home }).needed), [22500, 22500, 45000]);
  assert.deepEqual([ask({ home: 'another' }).enoughDown, ask({ home: 'another' }).missingDown], [false, 22500]);
  const poor = ask({ income: 1000, debts: 600 });
  assert.deepEqual([poor.room, poor.byIncome, poor.enoughIncome, poor.overIncome], [0, 0, false, 127500]);
});

test('switching banks: the cost is earned back in whole months', () => {
  const now = loan(90000, 240, 4), next = loan(90000, 240, 3.5), s = sums.switching({ now, next, cost: 800 });
  near(s.monthly, now.first - next.first); near(s.gain, now.interest - next.interest - 800);
  assert.ok((s.months - 1) * s.monthly < 800 && s.months * s.monthly >= 800);
  assert.equal(sums.switching({ now: next, next: now, cost: 0 }).months, 0);
});

test('each year of a loan adds up to the loan and its interest', () => {
  const plan = loan(100000, 120, 5), { repaid, interest } = sums.loanYears(plan), total = list => list.reduce((a, b) => a + b, 0);
  assert.equal(repaid.length, 10);
  near(total(repaid), 100000); near(total(interest), plan.interest);
});

test('rent or buy, investing and debts: the figures beside the charts', () => {
  const rows = [{ buy: 1, rent: 5 }, { buy: 4, rent: 5 }, { buy: 7, rent: 6 }], home = { price: 120000, down: 120000, loanYears: 25, rate: 4, upkeep: 1 };
  assert.deepEqual(sums.homeFacts(home, rows), { ahead: 1, even: 2, owning: 100 });
  assert.equal(sums.homeFacts(home, rows.slice(0, 2)).even, null);
  near(sums.homeFacts({ ...home, down: 20000 }, rows).owning, loan(100000, 300, 4).first + 100);
  assert.deepEqual(sums.investingFacts(10, [{ paid: 5, value: 5 }, { paid: 8, value: 11 }]), { reached: 1, growth: [0, 3] });
  assert.equal(sums.investingFacts(99, [{ paid: 5, value: 5 }]).reached, null);
  assert.deepEqual(sums.debtFacts({ rate: { interest: 10 }, size: { interest: 12 }, minimums: { interest: 30 } }, [{ minimum: 50 }, { minimum: 20 }], 5), { monthly: 75, sizeMore: 2, saved: 20 });
});

test('a payment schedule adds up to the cent, and the last payment clears the loan', () => {
  for (const [principal, months, rate, options] of [[127500, 300, 4.55], [127500, 300, 4.55, { linear: true }], [90000, 240, 3.9, { extra: 150, lump: 5000, lumpMonth: 24 }], [1200, 12, 0]]) {
    const rates = new Array(months).fill(rate), plan = finance.loan({ principal, months, rates, ...options });
    const s = sums.schedule({ principal, loan: plan, rates, year: 2027, month: 11 });
    const rows = Array.from({ length: plan.months }, (_, i) => s.flat.slice(i * 6, i * 6 + 6)), total = at => rows.reduce((sum, r) => sum + Math.round(r[at] * 100), 0);
    assert.equal(total(3), principal * 100);
    assert.equal(total(2), Math.round(s.total * 100)); assert.equal(total(4), Math.round(s.interest * 100));
    assert.equal(rows.at(-1)[5], 0);
    near(s.total, plan.total, 2); near(rows.at(-1)[2], plan.payments[plan.months - 1], 3);
    assert.ok(rows.every(r => r[4] >= 0 && Math.round(r[2] * 100) === Math.round(r[3] * 100) + Math.round(r[4] * 100)));
    assert.deepEqual(rows.slice(0, 3).map(r => r.slice(0, 2)), [[2027, 11], [2027, 12], [2028, 1]]);
  }
});

test('a shorter loan costs more a month and saves interest', () => {
  assert.deepEqual(sums.otherLength({ first: 700, interest: 90000 }, { first: 800, interest: 70000 }), { monthly: 100, saved: 20000 });
});

test('the schedule becomes a PDF with a page of figures and every payment', async () => {
  const documents = await openDocuments(new Uint8Array(readFileSync(new URL('../public/site/wasm/documents.wasm', import.meta.url))));
  const rates = new Array(480).fill(4), plan = finance.loan({ principal: 200000, months: 480, rates }), s = sums.schedule({ principal: 200000, loan: plan, rates, year: 2027, month: 2 });
  const lines = ['Title (a)', 'b', 'c', 'd', 'e', 'No.\tMonth\tPayment, €\tRepays\tInterest\tOwed', 'Borrowed\t€200,000'];
  const made = documents.schedule(s.flat, lines), text = new TextDecoder('latin1').decode(made);
  assert.equal(documents.pages(made), 11);
  assert.ok(text.includes('Title \\(a\\)') && text.includes('(480)') && text.includes('Jan 2067'));
  assert.equal(documents.schedule(s.flat.slice(1), lines), null);
});
