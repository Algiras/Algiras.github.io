import { lineChart, onResize } from './chart.js';
import { openFinance } from './finance.js';
import { highest, latest, lithuanianLimit, TERM_NAMES, TERMS, typicalMargin } from './rates.js';
import { roll } from './motion.js';
import { $, bindForm, dataControls, duration, el, facts, getJson, money, monthName, percent, row } from './ui.js';
import { heatGrid } from './visuals.js';

const flat = (rate, months) => new Array(months).fill(rate);
const signed = value => (Math.round(value) === 0 ? 'the same' : `${value > 0 ? '+' : '−'}${money(Math.abs(value))}`);

dataControls();
try {
  const [rates, countries, finance] = await Promise.all([getJson('data/rates.json'), getJson('data/countries.json'), openFinance()]);
  const form = $('form');
  const names = Object.fromEntries(countries.map(c => [c.code, c.name]));
  form.elements.country.append(...countries.filter(c => rates.mortgages[c.code]).map(c => el('option', { value: c.code }, c.name)));
  form.elements.term.append(...Object.entries(TERMS).map(([value, label]) => el('option', { value }, label)));
  const offers = country => ({ margin: typicalMargin(rates, country), fixedRate: Number(rates.mortgages[country].value.toFixed(2)) });
  const offer = offers('LT');
  let redraw = () => {};

  const show = (values, changed) => {
    if (changed === 'country' && values) { bound.set(offers(values.country)); return; }
    const principal = values ? values.price - values.down : 0;
    $('results').hidden = !(principal > 0);
    $('notice').textContent = !values ? 'Check the fields marked in red.' : principal <= 0 ? 'Your own money covers the whole price, so there is no loan to plan.' : '';
    if (!(principal > 0)) return;

    const months = values.years * 12;
    const [period, euribor] = latest(rates, values.term);
    const rate = euribor + values.margin;
    const average = rates.mortgages[values.country];
    $('source').textContent = `${TERM_NAMES[values.term]} averaged ${percent(euribor)} in ${monthName(period)}. New home loans in ${names[values.country]} averaged ${percent(average.value)} in ${monthName(average.period)}. Source: European Central Bank.`;

    const plan = finance.loan({ principal, months, rates: flat(rate, months) });
    roll($('payment'), plan.first, v => `${money(v)} a month`);
    $('explain').textContent = `You would borrow ${money(principal)} at ${percent(rate)}: Euribor ${percent(euribor)} plus the bank's ${percent(values.margin)}.`;
    facts($('facts'), [
      ['Interest in all', money(plan.interest)], ['Paid to the bank in all', money(plan.total)], ['Share of the price borrowed', percent(principal / values.price * 100, 0)],
    ]);

    $('borrower').hidden = $('limits').hidden = values.country !== 'LT';
    if (values.country === 'LT') showLimits(values, principal, months, rate);

    const fixedMonths = Math.min(values.fixedYears * 12, months);
    const fixed = finance.loan({ principal, months, rates: [...flat(values.fixedRate, fixedMonths), ...flat(rate, months - fixedMonths)] });
    const linear = finance.loan({ principal, months, linear: true, rates: flat(rate, months) });
    const options = [
      ['Equal payments with Euribor', plan],
      [`Fixed at ${percent(values.fixedRate)} for ${duration(fixedMonths)}, then Euribor`, fixed],
      ['Repay the same part of the loan each month', linear],
    ];
    let sooner = null;
    if (values.extra > 0 || values.lump > 0) {
      const extra = { principal, months, rates: flat(rate, months), extra: values.extra, lump: values.lump, lumpMonth: values.lumpYear * 12 };
      sooner = finance.loan(extra);
      options.push(['Pay extra and finish sooner', sooner, values.extra], ['Pay extra and lower the payment', finance.loan({ ...extra, shorten: false }), values.extra]);
    }
    $('options').replaceChildren(...options.map(([name, l, extra = 0]) => row(name, money(l.first + extra), money(l.highest + extra), money(l.interest), duration(l.months))));

    const peak = highest(rates, values.term);
    $('peak').textContent = `In the last ten years, ${TERM_NAMES[values.term]} was highest in ${monthName(peak[0])}, at ${percent(peak[1])}.`;
    const levels = [...new Set([Math.max(0, euribor - 1), euribor, euribor + 1, euribor + 2, euribor + 3, peak[1]].map(v => Number(v.toFixed(3))))].sort((a, b) => a - b);
    $('shocks').replaceChildren(...levels.map(level => {
      const changedLoan = finance.loan({ principal, months, rates: flat(level + values.margin, months) });
      const note = level === euribor ? ' (now)' : level === peak[1] ? ' (ten-year high)' : '';
      return row(`${percent(level)}${note}`, percent(level + values.margin), money(changedLoan.first), signed(changedLoan.first - plan.first));
    }));
    showSwitch(values, euribor);
    heatGrid($('grid'), {
      corner: 'Rate', rows: [-2, -1, 0, 1, 2].map(d => Number((rate + d).toFixed(2))).filter(r => r >= 0),
      columns: [...new Set([-10, -5, 0, 5, 10].map(d => values.years + d))].filter(y => y >= 5 && y <= 40),
      value: (r, y) => finance.loan({ principal, months: y * 12, rates: flat(r, y * 12) }).first, format: money,
      rowName: percent, columnName: y => duration(y * 12), isNow: (r, y) => y === values.years && r === Number(rate.toFixed(2)),
    });

    redraw = () => {
      const years = Array.from({ length: values.years + 1 }, (_, i) => i);
      const yearly = l => years.map(y => ((y - 1) * 12 < l.months ? l.balances[y * 12] : NaN));
      const step = Math.max(1, Math.ceil(values.years / 10));
      lineChart($('owed'), {
        title: 'Loan still owed by year', labels: years, xTitle: 'Year', formatX: String, formatY: money, xTicks: years.filter(y => y % step === 0),
        series: [
          { name: 'Equal payments', slot: 1, values: yearly(plan) },
          { name: 'Same part each month', slot: 2, values: yearly(linear) },
          ...(sooner ? [{ name: 'Paying extra', slot: 3, values: yearly(sooner) }] : []),
        ],
      });
      const paidIn = year => plan.payments.slice((year - 1) * 12, year * 12).reduce((a, b) => a + b, 0);
      const repaid = years.slice(1).map(year => plan.balances[(year - 1) * 12] - plan.balances[year * 12]);
      lineChart($('split'), {
        title: 'Loan and interest paid each year', labels: years.slice(1), xTitle: 'Year', formatX: String, formatY: money, stacked: true,
        xTicks: years.slice(1).flatMap((year, i) => (year % step === 0 || year === 1 ? [i] : [])),
        series: [{ name: 'Repays the loan', slot: 1, values: repaid }, { name: 'Interest', slot: 2, values: years.slice(1).map((year, i) => Math.max(0, paidIn(year) - repaid[i])) }],
      });
      const history = rates.euribor[values.term];
      $('history-title').textContent = `${TERM_NAMES[values.term]} since ${monthName(history[0][0])}`;
      lineChart($('history'), {
        title: 'Monthly average Euribor', labels: history.map(r => r[0]), xTitle: '', formatX: p => (p.endsWith('-01') ? p.slice(0, 4) : monthName(p)), formatY: v => percent(v, v % 1 ? 2 : 0),
        xTicks: history.flatMap((r, i) => (r[0].endsWith('-01') ? [i] : [])), series: [{ name: 'Euribor', slot: 1, values: history.map(r => r[1]) }],
      });
    };
    redraw();
  };

  const showLimits = (values, principal, months, rate) => {
    const limit = lithuanianLimit(finance.largestLoan, { ...values, months, rate });
    const ok = limit.enoughIncome && limit.enoughDown;
    const reasons = [
      limit.enoughIncome
        ? `Income: yes. Tested at ${percent(limit.testRate)}, your pay supports a loan of up to ${money(limit.byIncome)}.`
        : `Income: no. Tested at ${percent(limit.testRate)}, your pay supports ${money(limit.byIncome)}, which is ${money(principal - limit.byIncome)} less than you need.`,
      limit.enoughDown
        ? `Own money: yes. You need at least ${money(limit.needed)}.`
        : `Own money: no. You need at least ${money(limit.needed)}, so ${money(limit.needed - values.down)} more.`,
    ];
    $('verdict').className = `verdict ${ok ? 'good' : 'bad'}`;
    $('verdict').replaceChildren(el('p', {}, el('strong', {}, ok ? 'It fits the legal limits.' : 'Not as entered.')), ...reasons.map(text => el('p', {}, text)));
  };

  const showSwitch = (values, euribor) => {
    const months = values.yearsLeft * 12;
    const now = finance.loan({ principal: values.owed, months, rates: flat(euribor + values.marginNow, months) });
    const next = finance.loan({ principal: values.owed, months, rates: flat(euribor + values.marginNew, months) });
    const monthly = now.first - next.first, gain = now.interest - next.interest - values.cost;
    $('switching').textContent = monthly <= 0
      ? 'No. The new margin does not lower your payment.'
      : gain <= 0
        ? `No. You would save ${money(monthly)} a month, but never earn back the cost.`
        : `Yes. You would pay ${money(monthly)} less a month, earn back the cost in ${duration(Math.max(1, Math.ceil(values.cost / monthly)))}, and be ${money(gain)} better off in the end.`;
  };

  const bound = bindForm(form, 'loans', {
    country: 'LT', price: 150000, down: 22500, years: 25, term: '6m', ...offer, fixedYears: 5, extra: 100, lump: 0, lumpYear: 5,
    income: 2500, debts: 0, first: true, owed: 90000, yearsLeft: 20, marginNow: 1.9, marginNew: 1.4, cost: 800,
  }, show);
  onResize($('owed'), () => redraw());
} catch (error) {
  console.error(error);
  $('source').textContent = 'The planner could not start. Reload the page, or try a newer browser.';
}
