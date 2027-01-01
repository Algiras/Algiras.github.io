import { openModule } from './wasm.js';

/** Opens the finance module and returns its calculations. */
export async function openFinance(source = new URL('./wasm/finance.wasm', import.meta.url)) {
  const run = await openModule(source);
  return {
    /** `rates` holds the yearly rate in percent for every month. */
    loan({ principal, months, linear = false, extra = 0, lump = 0, lumpMonth = 0, shorten = true, rates }) {
      return run((wasm, heap) => {
        const summary = heap.room(Float64Array, 4);
        const balances = heap.room(Float64Array, months + 1);
        const payments = heap.room(Float64Array, months);
        const cleared = wasm.finance_loan(principal, months, +linear, extra, lump, lumpMonth, +shorten,
          ...heap.put(Float64Array.from(rates)).slice, ...summary.slice, ...balances.slice, ...payments.slice);
        if (cleared < 0) return null;
        const [interest, first, highest, total] = summary.read();
        return { months: cleared, interest, first, highest, total, balances: balances.read(), payments: payments.read() };
      });
    },

    /** One Lithuanian calculation. lithuania-rules.js names the numbers. */
    lithuania(job, amounts, entered, size) {
      const numbers = Float64Array.from(entered, Number);
      if (!numbers.every(Number.isFinite)) throw new Error('A number is missing.');
      return run((wasm, heap) => {
        const out = heap.room(Float64Array, size);
        if (wasm.finance_lithuania(job, ...heap.put(amounts).slice, ...heap.put(numbers).slice, ...out.slice) < 0) throw new Error(`No calculation ${job}`);
        return out.read();
      });
    },

    /** One row for today and one for the end of each year. */
    invest(p) {
      return run((wasm, heap) => {
        const summary = heap.room(Float64Array, 6), rows = heap.room(Float64Array, (p.years + 1) * 4);
        if (wasm.finance_invest(p.initial, p.monthly, p.raise, p.annualReturn, p.fee, p.tax, p.inflation, p.years, ...summary.slice, ...rows.slice) < 0) return null;
        const [paid, value, tax, kept, today, fees] = summary.read(), flat = rows.read();
        return { paid, value, tax, kept, today, fees, rows: Array.from({ length: p.years + 1 }, (_, i) => ({ paid: flat[i * 4], value: flat[i * 4 + 1], free: flat[i * 4 + 2], today: flat[i * 4 + 3] })) };
      });
    },

    /** `order` is 'rate', 'size' or 'minimums'. `months` is 0 when the debts never end. */
    debts(list, extra, order) {
      return run((wasm, heap) => {
        const put = name => heap.put(Float64Array.from(list, d => d[name])).slice;
        const summary = heap.room(Float64Array, 1), cleared = heap.room(Float64Array, list.length), totals = heap.room(Float64Array, 601);
        const months = wasm.finance_debts(...put('owed'), ...put('rate'), ...put('minimum'), extra, ['rate', 'size', 'minimums'].indexOf(order), ...summary.slice, ...cleared.slice, ...totals.slice);
        if (months < 0) return null;
        return { months, interest: summary.read()[0], cleared: [...cleared.read()], totals: [...totals.read()].slice(0, (months || 600) + 1) };
      });
    },

    /** What a buyer and a renter own today and after each year. */
    rentOrBuy(p) {
      return run((wasm, heap) => {
        const rows = heap.room(Float64Array, (p.years + 1) * 2);
        if (wasm.finance_home(p.price, p.down, p.buyingCost, p.sellingCost, p.rate, p.loanYears, p.upkeep, p.growth, p.rent, p.rentGrowth, p.investReturn, p.years, ...rows.slice) < 0) return null;
        const flat = rows.read();
        return Array.from({ length: p.years + 1 }, (_, i) => ({ buy: flat[i * 2], rent: flat[i * 2 + 1] }));
      });
    },

    /** Percent a year for payments [[amount, years since the first], …], negative when paid in. Null when there is no answer. */
    yearlyReturn: flows => run((wasm, heap) => {
      const found = wasm.finance_yearly_return(...[0, 1].flatMap(i => heap.put(Float64Array.from(flows, f => f[i])).slice));
      return found === -1000 ? null : found;
    }),

    /** `bands` is [[start, percent], …], lowest first. Each rate applies only inside its band. */
    banded: (amount, bands) => run((wasm, heap) => wasm.finance_banded(amount, ...[0, 1].flatMap(i => heap.put(Float64Array.from(bands, b => b[i])).slice))),

    /** An option's fair price, how it changes, and the chance it ends worth something. */
    option({ spot, strike, years, swing, rate, dividend = 0, put }) {
      return run((wasm, heap) => {
        const out = heap.room(Float64Array, 5);
        if (wasm.finance_option(spot, strike, years, swing, rate, dividend, +put, ...out.slice) < 0) return null;
        const [price, perShare, perDay, perSwing, chance] = out.read();
        return { price, perShare, perDay, perSwing, chance };
      });
    },

    /** The yearly swing that a price implies, or null when no swing fits. */
    impliedSwing({ spot, strike, years, rate, dividend = 0, put, price }) {
      const swing = run(wasm => wasm.finance_implied_swing(spot, strike, years, rate, dividend, +put, price));
      return swing < 0 ? null : swing;
    },

    largestLoan: (payment, rate, months) => run(wasm => wasm.finance_largest_loan(payment, rate, months)),

    retirement(p, paths = 4000, seed = 1) {
      return run((wasm, heap) => {
        const ages = Math.max(p.planTo - p.age, 0) + 1;
        const summary = heap.room(Float64Array, 3);
        const bands = heap.room(Float64Array, ages * 3);
        const count = wasm.finance_retire(p.age, p.retireAt, p.planTo, p.savings, p.monthly, p.spending, p.pension,
          p.annualReturn, p.swing, p.inflation, paths, seed, ...summary.slice, ...bands.slice);
        if (count < 0) return null;
        const [chance, safeSpending, atRetirement] = summary.read();
        const flat = bands.read(), rows = [];
        for (let i = 0; i < count; i++) rows.push({ age: p.age + i, low: flat[i * 3], middle: flat[i * 3 + 1], high: flat[i * 3 + 2] });
        return { chance, safeSpending, atRetirement, bands: rows };
      });
    },
  };
}
