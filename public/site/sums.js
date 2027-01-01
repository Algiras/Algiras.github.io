import { code } from './lithuania-rules.js';

/** What the household owns and owes already, in the order of OWN_MONEY in blood/finance/sums.blood. */
const HOMES = ['first', 'owned', 'half', 'another'];

/** Names what goes in and comes out of the smaller sums in blood/finance/sums.blood. `finance` is the opened finance module. */
export function openSums(finance) {
  const ask = finance.sums;
  return {
    /** The loan, its yearly rate and the percent of the price borrowed. */
    borrowing({ price, down, euribor, margin }) {
      const [principal, rate, share] = ask('borrowing', [price, down, euribor, margin], 3);
      return { principal, rate, share };
    },

    /** How much a bank in Lithuania may lend, and which limit decides. `home` is one of HOMES. */
    lendingLimit({ price, down, income, debts, months, rate, home }) {
      const [testRate, room, byIncome, needed, enoughIncome, enoughDown, overIncome, missingDown] = ask('lendingLimit', [price, down, income, debts, months, rate, code(HOMES, home)], 8);
      return { testRate, room, byIncome, needed, enoughIncome: enoughIncome === 1, enoughDown: enoughDown === 1, overIncome, missingDown };
    },

    /** Moving a loan to another bank. `now` and `next` are loans from the finance module. */
    switching({ now, next, cost }) {
      const [monthly, gain, months] = ask('switching', [now.first, now.interest, next.first, next.interest, cost], 3);
      return { monthly, gain, months };
    },

    /** What each year of a loan repays and what goes to interest. */
    loanYears(loan) {
      const out = ask('loanYears', [...loan.balances, ...loan.payments], loan.payments.length / 6);
      return { repaid: [...out].filter((_, i) => i % 2 === 0), interest: [...out].filter((_, i) => i % 2 === 1) };
    },

    /** Every payment in whole cents. `loan` comes from the finance module, and `rates` are those it was made with. */
    schedule({ principal, loan, rates, year, month }) {
      const count = loan.months, [total, interest, ...flat] = ask('paymentSchedule', [year, month, principal, count, ...rates.slice(0, count), ...loan.payments.slice(0, count)], 2 + count * 6);
      const [first, last] = [flat.slice(0, 6), flat.slice(-6)];
      return { total, interest, first: first[2], from: first.slice(0, 2), until: last.slice(0, 2), flat };
    },

    /** How much more a month another length costs, and the interest it saves. Both are schedules. */
    otherLength(yours, other) {
      const [monthly, saved] = ask('otherLength', [yours.first, yours.interest, other.first, other.interest], 2);
      return { monthly, saved };
    },

    /** `plans` holds the plans by order from the finance module. */
    debtFacts(plans, list, extra) {
      const [monthly, sizeMore, saved] = ask('debtFacts', [plans.rate.interest, plans.size.interest, plans.minimums.interest, extra, ...list.map(d => d.minimum)], 3);
      return { monthly, sizeMore, saved };
    },

    /** `ahead` is how much richer the buyer is at the end, `even` the year buying catches up, or null. */
    homeFacts({ price, down, loanYears, rate, upkeep }, rows) {
      const [ahead, even, owning] = ask('homeFacts', [price, down, loanYears, rate, upkeep, ...rows.flatMap(r => [r.buy, r.rent])], 3);
      return { ahead, even: even < 0 ? null : even, owning };
    },

    /** The year the goal is reached, or null, and the growth by year. */
    investingFacts(goal, rows) {
      const [reached, ...growth] = ask('investingFacts', [goal, ...rows.flatMap(r => [r.paid, r.value])], rows.length + 1);
      return { reached: reached < 0 ? null : reached, growth };
    },

    /** The first amount goes in at once, the rest evenly month by month. `yearly` is null when there is no answer. */
    moneyReturn({ initial, added, final, length, unit, inflation }, rates = []) {
      const [paid, time, found, yearly, gain, part, real, ...at] = ask('moneyReturn', [initial, added, final, length, { years: 1, months: 12, days: 365.25 }[unit], inflation, ...rates], 7 + rates.length);
      return { paid, time, yearly: found ? yearly : null, gain, part, real, at };
    },

    /** Sums of `rows`, [[name, amount], …], by name, largest first, with their percent of all. */
    groups(rows) {
      const names = [...new Set(rows.map(([name]) => name))], out = ask('addGroups', [names.length, ...rows.flatMap(([name, value]) => [names.indexOf(name), value])], names.length * 2);
      return names.map((name, i) => ({ name, value: out[i], percent: out[names.length + i] })).sort((a, b) => b.value - a.value);
    },
  };
}
