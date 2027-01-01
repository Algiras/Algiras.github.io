import { lineChart, onResize } from './chart.js';
import { openFinance } from './finance.js';
import { highest, latest, TERM_NAMES, TERMS, typicalMargin } from './rates.js';
import { roll } from './motion.js';
import { openDocuments } from './pdf.js';
import { openSums } from './sums.js';
import { $, bindForm, dataControls, download, duration, el, facts, getJson, money, monthName, percent, row } from './ui.js';
import { heatGrid } from './visuals.js';

const flat = (rate, months) => new Array(months).fill(rate);
const monthOf = ([year, month]) => monthName(`${year}-${String(month).padStart(2, '0')}`);
const WAYS = { equal: 'Equal payments with Euribor', fixed: 'Fixed rate first, then Euribor', linear: 'The same part of the loan each month', extra: 'Equal payments, paying extra' };
const signed = value => (Math.round(value) === 0 ? 'the same' : `${value > 0 ? '+' : '−'}${money(Math.abs(value))}`);

dataControls();
try {
  const [rates, countries, finance] = await Promise.all([getJson('data/rates.json'), getJson('data/countries.json'), openFinance()]);
  const sums = openSums(finance), form = $('form');
  const names = Object.fromEntries(countries.map(c => [c.code, c.name]));
  form.elements.country.append(...countries.filter(c => rates.mortgages[c.code]).map(c => el('option', { value: c.code }, c.name)));
  form.elements.term.append(...Object.entries(TERMS).map(([value, label]) => el('option', { value }, label)));
  form.elements.startMonth.append(...Array.from({ length: 12 }, (_, i) => el('option', { value: i + 1 }, new Date(Date.UTC(2000, i)).toLocaleDateString('en-IE', { month: 'long', timeZone: 'UTC' }))));
  const offers = country => ({ margin: typicalMargin(finance, rates, country), fixedRate: Number(rates.mortgages[country].value.toFixed(2)) });
  const offer = offers('LT');
  let redraw = () => {}, redrawLengths = () => {};

  const show = (values, changed) => {
    if (changed === 'country' && values) { bound.set(offers(values.country)); return; }
    const [period, euribor] = values ? latest(rates, values.term) : [];
    const { principal, rate, share } = values ? sums.borrowing({ ...values, euribor }) : { principal: 0 };
    $('results').hidden = !(principal > 0);
    $('notice').textContent = !values ? 'Check the fields marked in red.' : principal <= 0 ? 'Your own money covers the whole price, so there is no loan to plan.' : '';
    if (!(principal > 0)) return;

    const months = values.years * 12;
    const average = rates.mortgages[values.country];
    $('source').textContent = `${TERM_NAMES[values.term]} averaged ${percent(euribor)} in ${monthName(period)}. New home loans in ${names[values.country]} averaged ${percent(average.value)} in ${monthName(average.period)}. Source: European Central Bank.`;

    const plan = finance.loan({ principal, months, rates: flat(rate, months) });
    roll($('payment'), plan.first, v => `${money(v)} a month`);
    $('explain').textContent = `You would borrow ${money(principal)} at ${percent(rate)}: Euribor ${percent(euribor)} plus the bank's ${percent(values.margin)}.`;
    facts($('facts'), [
      ['Interest in all', money(plan.interest)], ['Paid to the bank in all', money(plan.total)], ['Share of the price borrowed', percent(share, 0)],
    ]);

    $('borrower').hidden = $('limits').hidden = values.country !== 'LT';
    if (values.country === 'LT') showLimits(values, months, rate);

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
      const at = sums.borrowing({ ...values, euribor: level }).rate;
      const changedLoan = finance.loan({ principal, months, rates: flat(at, months) });
      const note = level === euribor ? ' (now)' : level === peak[1] ? ' (ten-year high)' : '';
      return row(`${percent(level)}${note}`, percent(at), money(changedLoan.first), signed(changedLoan.first - plan.first));
    }));
    showSwitch(values, euribor);
    showLengths(values, principal, rate, euribor);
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
      const { repaid, interest } = sums.loanYears(plan);
      lineChart($('split'), {
        title: 'Loan and interest paid each year', labels: years.slice(1), xTitle: 'Year', formatX: String, formatY: money, stacked: true,
        xTicks: years.slice(1).flatMap((year, i) => (year % step === 0 || year === 1 ? [i] : [])),
        series: [{ name: 'Repays the loan', slot: 1, values: repaid }, { name: 'Interest', slot: 2, values: interest }],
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

  const showLimits = (values, months, rate) => {
    const limit = sums.lendingLimit({ ...values, months, rate });
    const ok = limit.enoughIncome && limit.enoughDown;
    const reasons = [
      limit.enoughIncome
        ? `Income: yes. Tested at ${percent(limit.testRate)}, your pay supports a loan of up to ${money(limit.byIncome)}.`
        : `Income: no. Tested at ${percent(limit.testRate)}, your pay supports ${money(limit.byIncome)}, which is ${money(limit.overIncome)} less than you need.`,
      limit.enoughDown
        ? `Own money: yes. You need at least ${money(limit.needed)}.`
        : `Own money: no. You need at least ${money(limit.needed)}, so ${money(limit.missingDown)} more.`,
    ];
    $('verdict').className = `verdict ${ok ? 'good' : 'bad'}`;
    $('verdict').replaceChildren(el('p', {}, el('strong', {}, ok ? 'It fits the legal limits.' : 'Not as entered.')), ...reasons.map(text => el('p', {}, text)));
  };

  const showLengths = (values, principal, rate, euribor) => {
    const plans = [...new Set([values.years, values.otherA, values.otherB])].sort((a, b) => a - b).map(years => {
      const months = years * 12, fixed = values.way === 'fixed' ? Math.min(values.fixedYears * 12, months) : 0;
      const rates = [...flat(values.fixedRate, fixed), ...flat(rate, months - fixed)];
      const extra = values.way === 'extra' ? { extra: values.extra, lump: values.lump, lumpMonth: values.lumpYear * 12 } : {};
      const loan = finance.loan({ principal, months, rates, linear: values.way === 'linear', ...extra });
      return { years, loan, ...sums.schedule({ principal, loan, rates, year: values.startYear, month: Number(values.startMonth) }) };
    });
    const yours = plans.find(p => p.years === values.years);
    $('length-rows').replaceChildren(...plans.map(p => row(`${duration(p.years * 12)}${p === yours ? ' (yours)' : ''}`, money(p.first), money(p.interest), money(p.total), monthOf(p.until))));
    $('schedules').replaceChildren(...plans.map(p => el('button', { type: 'button', class: p === yours ? 'main' : null, onclick: () => saveSchedule(p, plans, { values, principal, rate, euribor }) }, `${duration(p.years * 12)} schedule`)));
    $('length-notes').replaceChildren(...plans.filter(p => p !== yours).map(p => {
      const { monthly, saved } = sums.otherLength(yours, p);
      const change = Math.round(monthly) === 0 ? 'the first payment stays the same' : `the first payment is ${money(Math.abs(monthly))} ${monthly > 0 ? 'higher' : 'lower'}`;
      return el('p', {}, `Over ${duration(p.years * 12)}, ${change} and you pay ${money(Math.abs(saved))} ${saved >= 0 ? 'less' : 'more'} interest.`);
    }));
    $('saved').textContent = '';
    redrawLengths = () => {
      const longest = plans.at(-1).years, years = Array.from({ length: longest + 1 }, (_, i) => i), step = Math.max(1, Math.ceil(longest / 10));
      lineChart($('length-owed'), {
        title: 'Loan still owed by year for each length', labels: years, xTitle: 'Year', formatX: String, formatY: money, xTicks: years.filter(y => y % step === 0),
        series: plans.map((p, i) => ({ name: duration(p.years * 12), slot: i + 1, values: years.map(y => ((y - 1) * 12 < p.loan.months ? p.loan.balances[y * 12] : NaN)) })),
      });
    };
    redrawLengths();
  };

  let documents = null;
  const saveSchedule = async (plan, plans, { values, principal, rate, euribor }) => {
    try {
      documents ??= await openDocuments();
      const length = p => duration(p.years * 12);
      const made = documents.schedule(plan.flat, [
        `Loan payment schedule, ${length(plan)}`,
        `${values.way === 'fixed' ? `After the fixed years, Euribor` : 'Euribor'} is assumed to stay at ${percent(euribor)}. When it changes, so will the payments.`,
        'Compared with other lengths', 'Paid each year, €',
        'An estimate from algiras.github.io/loans.html, not an offer from a bank. Fees and insurance are not included.',
        ['No.', 'Month', 'Payment, €', 'Repays the loan, €', 'Interest, €', 'Still owed, €'].join('\t'),
        ...[
          ['Borrowed', money(principal)],
          ['Yearly rate', values.way === 'fixed' ? `${percent(values.fixedRate)} for ${duration(Math.min(values.fixedYears, plan.years) * 12)}, then ${percent(rate)}` : percent(rate)],
          ['How it is repaid', WAYS[values.way]], ['First payment', `${money(plan.first)} in ${monthOf(plan.from)}`],
          ['Interest in all', money(plan.interest)], ['Paid in all', money(plan.total)],
          ['Payments', String(plan.loan.months)], ['Last payment', monthOf(plan.until)],
          ['Length', 'First payment', 'Interest in all', 'Paid in all', 'Last payment'],
          ...plans.map(p => [`${length(p)}${p === plan ? ' (this one)' : ''}`, money(p.first), money(p.interest), money(p.total), monthOf(p.until)]),
        ].map(cells => cells.join('\t')),
      ]);
      if (!made) throw new Error('The schedule could not be drawn');
      const name = `loan-schedule-${plan.years}-years.pdf`;
      download(name, made, 'application/pdf');
      $('saved').textContent = `Saved ${name}.`;
    } catch (error) {
      console.error(error);
      $('saved').textContent = 'The PDF could not be made. Reload the page and try again.';
    }
  };

  const showSwitch = (values, euribor) => {
    const months = values.yearsLeft * 12;
    const [now, next] = [values.marginNow, values.marginNew].map(margin => finance.loan({ principal: values.owed, months, rates: flat(sums.borrowing({ ...values, euribor, margin }).rate, months) }));
    const { monthly, gain, months: back } = sums.switching({ now, next, cost: values.cost });
    $('switching').textContent = monthly <= 0
      ? 'No. The new margin does not lower your payment.'
      : gain <= 0
        ? `No. You would save ${money(monthly)} a month, but never earn back the cost.`
        : `Yes. You would pay ${money(monthly)} less a month, earn back the cost in ${duration(back)}, and be ${money(gain)} better off in the end.`;
  };

  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth() + 1);
  const bound = bindForm(form, 'loans', {
    country: 'LT', price: 150000, down: 22500, years: 25, term: '6m', ...offer, fixedYears: 5, extra: 100, lump: 0, lumpYear: 5,
    income: 2500, debts: 0, home: 'first', owed: 90000, yearsLeft: 20, marginNow: 1.9, marginNew: 1.4, cost: 800,
    otherA: 20, otherB: 30, way: 'equal', startMonth: next.getMonth() + 1, startYear: next.getFullYear(),
  }, show, ({ first, ...values }) => (first === undefined ? values : { home: String(first) === 'true' ? 'first' : 'another', ...values }));
  onResize($('owed'), () => redraw());
  onResize($('length-owed'), () => redrawLengths());
} catch (error) {
  console.error(error);
  $('source').textContent = 'The planner could not start. Reload the page, or try a newer browser.';
}
