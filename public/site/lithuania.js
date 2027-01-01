import { lineChart, onResize } from './chart.js';
import { openFinance } from './finance.js';
import { openRules } from './lithuania-rules.js';
import { roll } from './motion.js';
import { $, bindForm, dataControls, duration, facts, getJson, money, percent, row } from './ui.js';
import { barList, heatGrid } from './visuals.js';

const cents = value => value.toLocaleString('en-IE', { style: 'currency', currency: 'EUR' });

/** Connects one calculator. `show` gets its values and returns what to redraw when the width changes. */
function topic(id, section, defaults, show) {
  let redraw = () => {};
  bindForm($(`${id}-form`), section, defaults, values => {
    $(`${id}-results`).hidden = !values;
    $(`${id}-notice`).textContent = values ? '' : 'Check the fields marked in red.';
    if (values) { redraw = show(values) ?? redraw; redraw(); }
  });
  const chart = $(`${id}-chart`);
  if (chart) onResize(chart, () => redraw());
}

/** Stacked bars of where income goes, at several incomes. */
function splitChart(target, title, incomes, split) {
  const parts = incomes.map(split);
  lineChart(target, {
    title, labels: incomes, xTitle: 'Before tax', formatX: money, formatY: money, xTicks: incomes.flatMap((_, i) => (i % 2 ? [i] : [])), stacked: true,
    series: [{ name: 'You keep', slot: 1, values: parts.map(p => p.keep) }, { name: 'Sodra and health', slot: 2, values: parts.map(p => p.social) }, { name: 'Income tax', slot: 3, values: parts.map(p => p.tax) }],
  });
}

dataControls();
try {
  const [data, finance] = await Promise.all([getJson('data/lithuania.json'), openFinance()]);
  const rules = openRules(data, finance.banded);
  const checked = new Date(`${data.checked}T00:00:00Z`).toLocaleDateString('en-IE', { dateStyle: 'long', timeZone: 'UTC' });
  $('source').textContent = `Rules for ${data.year}, checked against the official pages on ${checked}. Each calculator links to its sources, which are in Lithuanian.`;
  if (new Date().getFullYear() > data.year) $('notice').textContent = `These are the rules of ${data.year}. Check the official pages for newer amounts.`;

  topic('homes', 'ltHomes', { main: 180000, others: 120000, owners: 1, mainRate: data.homes.mainRate }, values => {
    const owners = Number(values.owners), input = { ...values, owners }, tax = rules.homes(input);
    roll($('homes-answer'), tax.total, v => `${money(v)} a year`);
    const split = values.others > 0 && owners === 1 ? rules.homes({ ...input, owners: 2 }).total : tax.total;
    $('homes-explain').textContent = tax.total === 0 ? 'You would owe nothing.' : owners === 2 ? 'That is for both owners together. Each pays on their own share.'
      : split < tax.total ? `Two owners with equal shares would pay ${money(split)} together, because each has their own free part.` : '';
    facts($('homes-facts'), [['Main home', money(tax.mainTax)], ['Other homes', money(tax.otherTax)], ['A month', cents(tax.total / 12)]]);
    $('homes-bands').replaceChildren(...tax.bands.map(b => row(b.to ? `${money(b.from)} to ${money(b.to)}` : `Over ${money(b.from)}`, percent(b.rate, 1), money(b.taxed), money(b.tax))));
    for (const line of $('homes-bands').rows) line.cells[2].className = 'wide-only';
    const top = Math.max(400000, Math.ceil(values.others * 1.5 / 100000) * 100000), levels = Array.from({ length: 41 }, (_, i) => i * top / 40);
    return () => lineChart($('homes-chart'), {
      title: 'Yearly tax by value of other homes', labels: levels, xTitle: 'Value', formatX: money, formatY: money, xTicks: [0, 10, 20, 30, 40],
      series: [1, 2].map(n => ({ name: n === 1 ? 'One owner' : 'Two owners together', slot: n, values: levels.map(others => rules.homes({ main: 0, others, owners: n, mainRate: 0.1 }).total) })),
    });
  });

  topic('buy', 'ltBuy', { price: 150000, loan: 127500, objects: 1, other: 0 }, values => {
    const cost = rules.buying({ ...values, objects: Number(values.objects) }), cash = Math.max(0, values.price - values.loan);
    roll($('buy-answer'), cost.total, v => `${money(v)} in fees`);
    $('buy-explain').textContent = `That is ${percent(cost.total / values.price * 100)} of the price.`;
    facts($('buy-facts'), [['Your own money', money(cash)], ['Fees and other costs', money(cost.total + values.other)], ['Cash to have ready', money(cash + cost.total + values.other)]]);
    barList($('buy-costs'), [['Notary, sale', cost.sale], ['Notary, mortgage', cost.mortgage], ['Notary, request', cost.request], ['Register, ownership', cost.ownership], ['Register, mortgage', cost.mortgageRecord]]
      .map(([name, value]) => ({ name, value, text: cents(value) })));
  });

  topic('sell', 'ltSell', { case: 'short', bought: 120000, sold: 160000, costs: 1000, other: 0 }, values => {
    const gain = values.sold - values.bought - values.costs, free = values.case !== 'short';
    const { tax } = free ? { tax: 0 } : rules.selling({ gain, other: values.other });
    roll($('sell-answer'), tax, v => (v ? `${money(v)} of tax` : 'No tax'));
    $('sell-explain').textContent = gain <= 0 ? 'You sell without a gain, so there is nothing to tax.'
      : { short: `You made ${money(gain)}, and ${percent(tax / gain * 100, 1)} of it goes to tax.`, long: 'Property owned for more than 5 years is free of income tax since 2026.', lived: 'A home where you were registered for the last 2 years is free of income tax.', next: 'The money you spend on your next home within a year is free of income tax, if you register as living there.' }[values.case];
    facts($('sell-facts'), [['Gain', money(gain)], ['Gain after tax', money(gain - tax)], ['15% rate up to', money(data.otherIncome.upTo * data.averageWage)]]);
    barList($('sell-levels'), [...new Set([10000, 25000, 50000, 100000, 200000, ...(gain > 0 ? [Math.round(gain)] : [])])].sort((a, b) => a - b).map(g => {
      const level = rules.selling({ gain: g, other: values.other }).tax;
      return { name: money(g), value: level, text: money(level), on: g === Math.round(gain) && !free };
    }));
  });

  topic('rent', 'ltRent', { rent: 600, homes: 1, licence: 400, other: 0 }, values => {
    const r = rules.renting(values), best = Math.min(r.plain, r.licensed), saved = Math.abs(r.plain - r.licensed);
    roll($('rent-answer'), best, v => `${money(v)} a year`);
    $('rent-explain').textContent = saved < 1 ? 'Both ways cost the same.' : `${r.licensed < r.plain ? 'A business licence' : 'Paying income tax'} costs ${money(saved)} a year less.`;
    facts($('rent-facts'), [['Rent a year', money(r.income)], ['You keep', money(r.income - best)], ['You keep a month', money((r.income - best) / 12)]]);
    barList($('rent-ways'), [['Business licence', r.licensed], ['Income tax', r.plain]].map(([name, value]) => ({ name, value, text: money(value), on: value === best })));
    const top = Math.max(2000, Math.ceil(values.rent * 1.5 / 1000) * 1000), levels = Array.from({ length: 41 }, (_, i) => i * top / 40);
    return () => lineChart($('rent-chart'), {
      title: 'Yearly tax by monthly rent', labels: levels, xTitle: 'Rent a month', formatX: money, formatY: money, xTicks: [0, 10, 20, 30, 40],
      series: [['Business licence', 'licensed'], ['Income tax', 'plain']].map(([name, key], i) => ({ name, slot: i + 1, values: levels.map(rent => rules.renting({ ...values, rent })[key]) })),
    });
  });

  topic('shares', 'ltShares', { gain: 5000, held: 'short', other: 0 }, values => {
    const s = rules.shares(values), best = Math.min(s.plain, s.account), saved = Math.abs(s.plain - s.account);
    roll($('shares-answer'), best, v => (v ? `${money(v)} of tax` : 'No tax'));
    $('shares-explain').textContent = saved < 1 ? 'Both ways cost the same.' : `That is ${s.plain < s.account ? 'selling from an ordinary account' : 'using an investment account'}. The other way costs ${money(saved)} more.`;
    facts($('shares-facts'), [['Gain after tax', money(values.gain - best)], ['Free outside the account', money(data.shares.free)], ['15% rate up to', money(data.otherIncome.upTo * data.averageWage)]]);
    barList($('shares-ways'), [['Ordinary account', s.plain], ['Investment account', s.account]].map(([name, value]) => ({ name, value, text: money(value), on: value === best })));
    const top = Math.max(100000, Math.ceil(values.gain * 1.5 / 50000) * 50000), levels = Array.from({ length: 41 }, (_, i) => i * top / 40);
    return () => lineChart($('shares-chart'), {
      title: 'Tax by size of the gain', labels: levels, xTitle: 'Gain', formatX: money, formatY: money, xTicks: [0, 10, 20, 30, 40],
      series: [['Ordinary account', 'plain'], ['Investment account', 'account']].map(([name, key], i) => ({ name, slot: i + 1, values: levels.map(gain => rules.shares({ ...values, gain })[key]) })),
    });
  });

  topic('jobless', 'ltJobless', { pay: 2000 }, values => {
    const steps = rules.jobless(values), net = rules.pay({ gross: values.pay }).net, total = steps.reduce((a, b) => a + b, 0) * 3;
    roll($('jobless-answer'), steps[0], v => `${money(v)} a month`);
    $('jobless-explain').textContent = `That is for the first three months${values.pay ? `, about ${percent(steps[0] / net * 100, 0)} of your pay after tax` : ''}. No income tax is taken from it.`;
    facts($('jobless-facts'), [['All nine months', money(total)], ['Lowest benefit', money(data.jobless.min)], ['Highest benefit', cents(data.jobless.max)]]);
    barList($('jobless-months'), steps.map((value, i) => ({ name: `Months ${i * 3 + 1} to ${i * 3 + 3}`, value, text: cents(value), on: i === 0 })));
  });

  topic('sick', 'ltSick', { pay: 2000, days: 5, employerRate: 62.06, care: false }, values => {
    const s = rules.sick(values), net = s.employerNet + s.sodraNet;
    roll($('sick-answer'), net, v => `${money(v)} after tax`);
    $('sick-explain').textContent = `That is for ${values.days} working ${values.days === 1 ? 'day' : 'days'}. Working them would bring ${money(s.usual)}${s.usual > net ? `, so you lose ${money(s.usual - net)}` : ''}.`;
    facts($('sick-facts'), [['Before tax', money(s.employer + s.sodra)], ['From Sodra, a day before tax', cents(s.sodraDay)], ['Sodra\u2019s limits for a day', `${cents(data.sick.min)} to ${cents(rules.sick({ ...values, pay: 1e6 }).sodraDay)}`]]);
    const named = (days, name) => `${name}, ${days} ${days === 1 ? 'day' : 'days'}`;
    barList($('sick-who'), [[named(s.byEmployer, 'Employer'), s.employerNet], [named(s.bySodra, 'Sodra'), s.sodraNet]].map(([name, value]) => ({ name, value, text: money(value) })));
    const labels = Array.from({ length: Math.max(21, values.days) + 1 }, (_, i) => i), step = Math.ceil(labels.length / 8), at = labels.map(days => rules.sick({ ...values, days }));
    return () => lineChart($('sick-chart'), {
      title: 'Sick pay and usual pay by days missed', labels, xTitle: 'Working days missed', formatX: String, formatY: money, xTicks: labels.filter(i => i % step === 0),
      series: [{ name: 'Sick pay', slot: 1, values: at.map(a => a.employerNet + a.sodraNet) }, { name: 'Usual pay', slot: 2, values: at.map(a => a.usual) }],
    });
  });

  topic('childcare', 'ltChildcare', { pay: 2000, otherPay: 2500, until: '18', both: true }, values => {
    const until = Number(values.until), plans = [18, 24].map(age => ({ age, ...rules.childcare({ ...values, until: age }) }));
    const plan = plans.find(p => p.age === until), later = plan.months.find(m => m.age === 4), last = plan.months.at(-1), other = last.other ? last : null;
    roll($('childcare-answer'), plan.total, v => `${money(v)} in all`);
    $('childcare-explain').textContent = `That is after tax and health cover, over ${plan.months.length} months. ${plans[1].total > plans[0].total ? 'Until 24 months pays more in all, but less each month.' : 'Until 18 months pays more in all.'}`;
    facts($('childcare-facts'), [['First 2 months, each', money(plan.months[0].net)], [until === 18 ? 'Then, a month' : 'Then, until 12 months old', money(later.net)],
      ...(until === 24 ? [['After 12 months old', money(plan.months.find(m => m.age === 12).net)]] : []), ...(other ? [['Other parent, each month', money(other.net)]] : [])]);
    barList($('childcare-ways'), plans.map(p => ({ name: `${p.age} months`, value: p.total, text: money(p.total), on: p.age === until })));
    const labels = plans[1].months.map(m => m.age);
    return () => lineChart($('childcare-chart'), {
      title: 'Benefit after tax by age of the child', labels, xTitle: 'Child\u2019s age in months', formatX: String, formatY: money, xTicks: labels.flatMap((age, i) => (age % 4 === 0 ? [i] : [])),
      series: plans.map((p, i) => ({ name: `Until ${p.age} months old`, slot: i + 1, values: labels.map(age => p.months.find(m => m.age === age)?.net ?? 0) })),
    });
  });

  topic('staff', 'ltStaff', { shares: 1000, pays: 1, worth: 11, sells: 15, gross: 3000 }, values => {
    const s = rules.staffOptions(values), better = s.late.keep - s.early.keep;
    roll($('staff-answer'), s.late.keep, v => `${money(v)} after 3 years`);
    $('staff-explain').textContent = better >= 1 ? `Used before three years have passed, the same shares would leave you ${money(better)} less.` : better <= -1 ? `Used before three years have passed, the same shares would leave you ${money(-better)} more, because the sale is taxed less.` : 'Waiting three years makes no difference here.';
    facts($('staff-facts'), [['Discount when you get them', money(s.benefit)], ['Gain before tax', money((values.sells - values.pays) * values.shares)], ['You pay for the shares', money(values.pays * values.shares)]]);
    barList($('staff-ways'), [['After 3 years', s.late], ['Before 3 years', s.early]].map(([name, way], i) => ({ name, value: way.keep, text: money(way.keep), on: i === 0 })));
    $('staff-parts').replaceChildren(...[['Income tax on the discount', 'job'], ['Sodra and health', 'social'], ['Tax when you sell', 'sale']].map(([name, key]) => row(name, money(s.early[key]), money(s.late[key]))));
  });

  topic('pay', 'ltPay', { gross: 2500, children: 0, saving: false }, values => {
    const p = rules.pay(values), next = rules.pay({ ...values, gross: values.gross + 100 }).net - p.net;
    roll($('pay-answer'), p.net, v => `${money(v)} a month`);
    $('pay-explain').textContent = `You keep ${percent(p.net / values.gross * 100, 0)} of your pay. From a raise of €100 you would keep ${money(next)}.`;
    facts($('pay-facts'), [
      ['Income tax', money(p.tax)], ['Sodra and health', money(p.social)], ...(values.saving ? [['Your pension fund', money(p.saved)]] : []), ['Employer pays', money(p.employer)],
      ...(values.children ? [['Child benefit a month', cents(p.childBenefit)], ['Tax back a year', money(p.childRefund)]] : []),
    ]);
    const levels = Array.from({ length: 10 }, (_, i) => data.minimumWage + i * 500);
    return () => splitChart($('pay-chart'), 'Where each monthly salary goes', levels, gross => { const r = rules.pay({ gross }); return { keep: r.net, social: r.social, tax: r.tax }; });
  });

  topic('receive', 'ltReceive', { value: 60000, from: 'other' }, values => {
    const close = values.from === 'close', r = rules.receiving({ value: values.value, close }), less = Math.abs(r.gift - r.inherited);
    roll($('receive-answer'), r.inherited, v => (v ? `${money(v)} if inherited` : 'No tax if inherited'));
    $('receive-explain').textContent = close ? 'A gift from close family is free of tax too, whatever its value.' : less < 1 ? 'As a gift it would cost the same.' : `As a gift it would cost ${money(r.gift)}, which is ${money(less)} ${r.gift > r.inherited ? 'more' : 'less'}.`;
    facts($('receive-facts'), [['You keep if inherited', money(values.value - r.inherited)], ['You keep as a gift', money(values.value - r.gift)]]);
    barList($('receive-ways'), [['Inherited', r.inherited], ['A gift', r.gift]].map(([name, value], i) => ({ name, value, text: money(value), on: i === 0 })));
    const top = Math.max(300000, Math.ceil(values.value * 1.5 / 100000) * 100000), levels = Array.from({ length: 61 }, (_, i) => i * top / 60);
    return () => lineChart($('receive-chart'), {
      title: 'Tax by value, inherited and as a gift', labels: levels, xTitle: 'Value', formatX: money, formatY: money, xTicks: [0, 15, 30, 45, 60],
      series: [['Inherited', 'inherited'], ['A gift', 'gift']].map(([name, key], i) => ({ name, slot: i + 1, values: levels.map(value => rules.receiving({ value })[key]) })),
    });
  });

  topic('pension', 'ltPension', { value: 15000, own: 7000, state: 4000, oldAge: false, gross: 2500, years: 20, annualReturn: 5 }, values => {
    const p = rules.pensionFund(values), stay = p.stay.at(-1), alone = p.alone.at(-1), after = duration(values.years * 12);
    roll($('pension-answer'), p.leave, v => `${money(v)} if you leave`);
    $('pension-explain').textContent = `The other ${money(values.value - p.leave)} goes to Sodra and adds about ${cents(p.pension)} a month to your state pension.`
      + (stay > alone ? ` In ${after}, staying could give you ${money(stay - alone)} more than leaving and investing the same yourself.${p.pension > 0 ? ` That is ${Math.round((stay - alone) / p.pension / 12)} years of the extra pension.` : ''}` : '');
    facts($('pension-facts'), [['Take a quarter and stay', money(p.part)], ['You add a month', cents(p.monthly.own)], ['The state adds a month', cents(p.monthly.state)]]);
    barList($('pension-now'), [['Leave', p.leave], ['Take a quarter and stay', p.part]].map(([name, value]) => ({ name, value, text: money(value) })));
    const labels = p.stay.map((_, i) => i), step = Math.ceil(values.years / 8);
    return () => lineChart($('pension-chart'), {
      title: 'Value by year, staying and leaving', labels, xTitle: 'Years from now', formatX: String, formatY: money, xTicks: labels.filter(i => i % step === 0),
      series: [{ name: 'Stay in the fund', slot: 1, values: p.stay }, { name: 'Leave and invest the same yourself', slot: 2, values: p.alone }],
    });
  });

  topic('self', 'ltSelf', { income: 30000, method: 'flat', costs: 5000, children: 0, saving: false }, values => {
    $('self-costs').hidden = values.method === 'flat';
    const ask = income => rules.selfEmployed({ income, costs: values.method === 'flat' ? null : Math.min(values.costs, income), saving: values.saving, children: values.children });
    const r = ask(values.income), paid = r.tax + r.social + r.health;
    roll($('self-answer'), r.kept, v => `${money(v)} a year`);
    $('self-explain').textContent = `That is ${money(r.kept / 12)} a month${values.method === 'real' ? ', after your costs' : ', before any costs you really have'}. Taxes take ${percent(values.income ? paid / values.income * 100 : 0, 1)} of your income.`;
    facts($('self-facts'), [['Taxed profit', money(r.profit)], ['Income tax', money(r.tax)], ['Sodra', money(r.social)], ['Health', money(r.health)], ...(values.children ? [['Saved for children', money(r.relief)]] : [])]);
    const levels = Array.from({ length: 10 }, (_, i) => (i + 1) * 10000);
    return () => splitChart($('self-chart'), 'Where each yearly income goes, with flat costs', levels, income => { const s = rules.selfEmployed({ income }); return { keep: s.kept, social: s.social + s.health, tax: s.tax }; });
  });

  topic('car', 'ltCar', { co2: 155, fuel: 'petrol' }, values => {
    const tax = rules.car(values);
    roll($('car-answer'), tax, v => (v ? cents(v) : 'No tax'));
    $('car-explain').textContent = tax ? `For ${values.co2} g/km, paid once when you register the car.` : `Cars up to ${data.car.free} g/km are free.`;
    facts($('car-facts'), Object.entries({ Petrol: 'petrol', Diesel: 'diesel', 'With gas': 'gas' }).map(([name, fuel]) => [name, cents(rules.car({ ...values, fuel }))]));
    const fuels = { petrol: 'Petrol', diesel: 'Diesel', gas: 'With gas' };
    heatGrid($('car-grid'), {
      corner: 'CO₂, g/km', rows: [...new Set([130, 140, 160, 180, 200, 250, 300, values.co2])].sort((a, b) => a - b), columns: Object.keys(fuels),
      value: (co2, fuel) => rules.car({ co2, fuel }), format: cents, columnName: f => fuels[f], isNow: (co2, fuel) => co2 === values.co2 && fuel === values.fuel,
    });
  });
  // The page has grown since the browser looked for the calculator in the address.
  document.getElementById(location.hash.slice(1).split('?')[0])?.scrollIntoView({ behavior: 'instant' });
} catch (error) {
  console.error(error);
  $('source').textContent = 'The calculators could not start. Reload the page, or try a newer browser.';
}
