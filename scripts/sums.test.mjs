import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openFinance } from '../public/site/finance.js';
import { openSums } from '../public/site/sums.js';

const finance = await openFinance(new Uint8Array(readFileSync(new URL('../public/site/wasm/finance.wasm', import.meta.url))));
const sums = openSums(finance);
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const loan = (principal, months, rate) => finance.loan({ principal, months, rates: new Array(months).fill(rate) });

test('the limits of the Bank of Lithuania: half of income, tested at 6%, and 10% or 30% of your own money', () => {
  const ask = values => sums.lendingLimit({ price: 150000, down: 22500, income: 2500, debts: 0, months: 300, rate: 4, first: true, ...values });
  const limit = ask({});
  assert.deepEqual([limit.testRate, limit.room, limit.needed, limit.enoughIncome, limit.enoughDown], [6, 1250, 15000, true, true]);
  near(loan(limit.byIncome, 300, 6).first, 1250);
  assert.equal(ask({ rate: 7 }).testRate, 7);
  assert.deepEqual([ask({ first: false }).needed, ask({ first: false }).enoughDown, ask({ first: false }).missingDown], [45000, false, 22500]);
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
