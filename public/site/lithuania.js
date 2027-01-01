import { lineChart, onResize } from './chart.js';
import { openFinance } from './finance.js';
import { openRules, upgradeHomes } from './lithuania-rules.js';
import { roll } from './motion.js';
import { $, bindForm, bindRows, dataControls, duration, facts, getJson, money, percent, row } from './ui.js';
import { barList, heatGrid } from './visuals.js';

const cents = value => value.toLocaleString('en-IE', { style: 'currency', currency: 'EUR' });

/** Connects one calculator. `show` gets its values and returns what to redraw when the width changes. */
function topic(id, section, defaults, show, upgrade) {
  let redraw = () => {};
  const bound = bindForm($(`${id}-form`), section, defaults, (values, changed) => {
    $(`${id}-results`).hidden = !values;
    $(`${id}-notice`).textContent = values ? '' : 'Check the fields marked in red.';
    if (values) { redraw = show(values, changed) ?? redraw; redraw(); }
  }, upgrade);
  const chart = $(`${id}-chart`);
  if (chart) onResize(chart, () => redraw());
  return bound;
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

  const MOST = 8, property = (i, name, value, owner, lives) => ({ [`name${i}`]: name, [`value${i}`]: value, [`owner${i}`]: owner, [`lives${i}`]: lives });
  const noProperties = Object.assign({}, ...Array.from({ length: MOST }, (_, i) => property(i + 1, '', 0, 'me', 'none')));
  const homesBound = topic('homes', 'ltHomes', { ...noProperties, ...property(1, 'Our home', 180000, 'me', 'me'), ...property(2, 'Flat to rent out', 120000, 'me', 'none'), count: 2, mainRate: data.homes.mainRate }, (values, changed) => {
    const count = Number(values.count);
    // A person is registered in one place, so a new choice takes them out of the others.
    if (/^lives/.test(changed) && values[changed] !== 'none') {
      const now = values[changed], moved = {};
      for (let i = 1; i <= count; i++) {
        const key = `lives${i}`, was = values[key];
        if (key === changed || was === 'none') continue;
        const left = now === 'both' || was === now ? 'none' : was === 'both' ? (now === 'me' ? 'partner' : 'me') : was;
        if (left !== was) moved[key] = left;
      }
      if (Object.keys(moved).length) { homesBound.set(moved); return undefined; }
    }
    const list = Array.from({ length: count }, (_, i) => ({ name: values[`name${i + 1}`].trim() || `Property ${i + 1}`, value: values[`value${i + 1}`], owner: values[`owner${i + 1}`], lives: values[`lives${i + 1}`] }));
    const tax = rules.properties(list, values.mainRate), worth = list.reduce((sum, p) => sum + p.value, 0), notOwner = list.find(p => (p.lives === 'me' && p.owner === 'partner') || (p.lives === 'partner' && ['me', 'half'].includes(p.owner)));
    roll($('homes-answer'), tax.total, v => `${money(v)} a year`);
    $('homes-explain').textContent = [tax.total === 0 ? 'You would owe nothing.' : '',
      tax.total > tax.best + 0.5 ? `The least these homes could cost is ${tax.best ? `${money(tax.best)} a year` : 'nothing'}, if you were registered where it saves most.` : '',
      notOwner ? `Being registered in ${notOwner.name} only helps the person who owns it.` : ''].filter(Boolean).join(' ');
    facts($('homes-facts'), [['As a main home', money(tax.mainTax)], ['As second homes', money(tax.otherTax)], ['A month', cents(tax.total / 12)], ['Taxable value', money(worth)]]);
    barList($('homes-parts'), list.map((p, i) => ({ name: p.name, value: tax.parts[i], text: money(tax.parts[i]), on: tax.homes.includes(p) })));
    barList($('homes-ways'), [['As you entered it', tax.total], ['Registered where it saves most', tax.best], ['Registered in none of them', tax.unregistered]].map(([name, value], i) => ({ name, value, text: money(value), on: i === 0 })));
    $('homes-bands').replaceChildren(...tax.bands.map(b => row(b.to ? `${money(b.from)} to ${money(b.to)}` : `Over ${money(b.from)}`, percent(b.rate, 1), money(b.taxed), money(b.tax))));
    for (const line of $('homes-bands').rows) line.cells[2].className = 'wide-only';
    const top = Math.max(400000, Math.ceil(worth * 1.5 / 100000) * 100000), levels = Array.from({ length: 41 }, (_, i) => i * top / 40);
    return () => lineChart($('homes-chart'), {
      title: 'Yearly tax by value of other homes', labels: levels, xTitle: 'Value', formatX: money, formatY: money, xTicks: [0, 10, 20, 30, 40],
      series: [1, 2].map(n => ({ name: n === 1 ? 'One owner' : 'Two owners together', slot: n, values: levels.map(others => rules.homes({ main: 0, others, owners: n, mainRate: 0.1 }).total) })),
    });
  }, upgradeHomes);

  bindRows($('homes-form'), homesBound, i => property(i, '', 0, 'me', 'none'));

  topic('buy', 'ltBuy', { price: 150000, loan: 127500, objects: 1, other: 0, family: 'no' }, values => {
    const cost = rules.buying({ ...values, objects: Number(values.objects) }), cash = Math.max(0, values.price - values.loan);
    roll($('buy-answer'), cost.total, v => `${money(v)} in fees`);
    const asked = values.family !== 'no', support = asked ? rules.youngFamily({ ...values, children: Number(values.family) }) : 0;
    $('buy-explain').textContent = `That is ${percent(cost.total / values.price * 100)} of the price.${!asked ? '' : support ? ` Support for young families could pay back up to ${money(support)} of your loan.` : values.price > data.youngFamily.maxPrice ? ` Support for young families is only for homes of up to ${money(data.youngFamily.maxPrice)}.` : ' Support for young families is only paid towards a loan.'}`;
    facts($('buy-facts'), [['Your own money', money(cash)], ['Fees and other costs', money(cost.total + values.other)], ['Cash to have ready', money(cash + cost.total + values.other)]]);
    barList($('buy-costs'), [['Notary, sale', cost.sale], ['Notary, mortgage', cost.mortgage], ['Notary, request', cost.request], ['Register, ownership', cost.ownership], ['Register, mortgage', cost.mortgageRecord]]
      .map(([name, value]) => ({ name, value, text: cents(value) })));
  });

  topic('sell', 'ltSell', { case: 'short', bought: 120000, sold: 160000, costs: 1000, other: 0, owners: 1 }, values => {
    const owners = Number(values.owners), taxOn = gain => rules.selling({ gain: gain / owners, other: values.other }).tax * owners;
    const gain = values.sold - values.bought - values.costs, free = values.case !== 'short';
    const tax = free ? 0 : taxOn(gain);
    roll($('sell-answer'), tax, v => (v ? `${money(v)} of tax` : 'No tax'));
    $('sell-explain').textContent = gain <= 0 ? 'You sell without a gain, so there is nothing to tax.'
      : { short: `You made ${money(gain)}, and ${percent(tax / gain * 100, 1)} of it goes to tax.${owners === 2 ? ' That is for both of you together.' : ''}`, long: 'Property owned for more than 5 years is free of income tax since 2026.', lived: 'A home where you were registered for the last 2 years is free of income tax.', next: 'The money you spend on your next home within a year is free of income tax, if you register as living there.' }[values.case];
    facts($('sell-facts'), [['Gain', money(gain)], ['Gain after tax', money(gain - tax)], ['15% rate up to', money(data.otherIncome.upTo * data.averageWage)]]);
    barList($('sell-levels'), [...new Set([10000, 25000, 50000, 100000, 200000, ...(gain > 0 ? [Math.round(gain)] : [])])].sort((a, b) => a - b).map(g => {
      const level = taxOn(g);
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

  topic('leaving', 'ltLeaving', { reason: '57', agreed: 2, pay: 2000, years: 6, unused: 10, notice: '1' }, values => {
    const l = rules.leaving(values), reason = values.reason, short = values.years < 1, times = Number(values.notice);
    $('leaving-agreed').hidden = reason !== '54';
    $('leaving-protected').hidden = reason !== '57';
    const notice = {
      54: 'You both agree when it ends.', 55: 'You give 20 days\u2019 notice.', 56: 'You give 5 working days\u2019 notice.',
      57: `The employer gives ${short ? `${2 * times} weeks\u2019` : times === 1 ? '1 month\u2019s' : `${times} months\u2019`} notice.`,
      58: 'There is no notice and no severance.', 59: 'The employer gives 3 working days\u2019 notice and at least 6 months of pay.', 62: '', 69: values.years > 2 ? '' : 'Severance is due only after more than 2 years.',
    }[reason];
    roll($('leaving-answer'), l.total, v => `${money(v)} before tax`);
    $('leaving-explain').textContent = [l.wages ? `Severance is ${l.wages} ${l.wages === 1 ? 'month' : 'months'} of pay.` : '', notice].filter(Boolean).join(' ');
    facts($('leaving-facts'), [['From the employer', money(l.severance + l.leave)], ['From Sodra', money(l.sodra)]]);
    barList($('leaving-parts'), [['Severance', l.severance], ['Unused holiday', l.leave], ['Long service, from Sodra', l.sodra]].map(([name, value]) => ({ name, value, text: money(value) })));
    barList($('leaving-ways'), [['57', 'Employer ends it'], ['59', 'Employer\u2019s will'], ['56', 'Important reason'], ['62', 'Bankruptcy'], ['69', 'Fixed term ends'], ['55', 'You resign']].map(([way, name]) => {
      const { total } = rules.leaving({ ...values, reason: way });
      return { name, value: total, text: money(total), on: way === reason };
    }));
  });

  topic('jobless', 'ltJobless', { pay: 2000, near: 'none' }, values => {
    const steps = rules.jobless(values), net = rules.pay({ gross: values.pay }).net, months = rules.joblessMonths(values.near), last = months - 6;
    const total = (steps[0] + steps[1]) * 3 + steps[2] * last;
    roll($('jobless-answer'), steps[0], v => `${money(v)} a month`);
    $('jobless-explain').textContent = `That is for the first three months${values.pay ? `, about ${percent(steps[0] / net * 100, 0)} of your pay after tax` : ''}. No income tax is taken from it.`;
    facts($('jobless-facts'), [[`All ${months} months`, money(total)], ['Lowest benefit', money(data.jobless.min)], ['Highest benefit', cents(data.jobless.max)]]);
    barList($('jobless-months'), steps.map((value, i) => ({ name: `Months ${i * 3 + 1} to ${i === 2 ? months : i * 3 + 3}`, value, text: cents(value), on: i === 0 })));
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

  topic('baby', 'ltBaby', { mother: 2000, father: 2500, paternityDays: 30, children: 1, longer: false }, values => {
    const b = rules.baby(values), usual = rules.pay({ gross: values.father }).net / data.sick.days * values.paternityDays * 5 / 7;
    roll($('baby-answer'), b.total, v => `${money(v)} in all`);
    $('baby-explain').textContent = `That is after tax, with ${b.maternity.calendarDays} days for the mother and ${values.paternityDays} for the father.${values.paternityDays && usual ? ` The father would get ${percent(b.paternity.net / usual * 100, 0)} of his usual pay after tax.` : ''}`;
    facts($('baby-facts'), [['Mother, before tax', money(b.maternity.gross)], ['Father, before tax', money(b.paternity.gross)], ['Child benefit a month', cents(data.pay.childBenefit * values.children)]]);
    barList($('baby-parts'), [['Mother, after tax', b.maternity.net], ['Father, after tax', b.paternity.net], ['Birth grant', b.grant]].map(([name, value]) => ({ name, value, text: money(value) })));
  });

  topic('childcare', 'ltChildcare', { pay: 2000, otherPay: 2500, until: '18', both: true, alone: false }, values => {
    for (const name of ['otherPay', 'both']) $('childcare-form').elements[name].closest('label').hidden = values.alone;
    const until = Number(values.until), plans = [18, 24].map(age => ({ age, ...rules.childcare({ ...values, until: age }) }));
    const plan = plans.find(p => p.age === until), later = plan.months.find(m => m.age === 4), last = plan.months.at(-1), other = last.other ? last : null;
    roll($('childcare-answer'), plan.total, v => `${money(v)} in all`);
    $('childcare-explain').textContent = `That is after tax and health cover, over ${plan.months.length} months. ${plans[1].total > plans[0].total ? 'Until 24 months pays more in all, but less each month.' : 'Until 18 months pays more in all.'}`;
    facts($('childcare-facts'), [['First 2 months, each', money(plan.months[0].net)], [until === 18 ? 'Then, a month' : 'Then, until 12 months old', money(later.net)],
      ...(until === 24 ? [['After 12 months old', money(plan.months.find(m => m.age === 12).net)]] : []), ...(other ? [['Other parent, each month', money(other.net)]] : values.alone ? [['Last 2 months, each', money(last.net)]] : [])]);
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

  topic('pay', 'ltPay', { gross: 2500, children: 0, saving: false, relief: 'usual' }, values => {
    const p = rules.pay(values), next = rules.pay({ ...values, gross: values.gross + 100 }).net - p.net;
    roll($('pay-answer'), p.net, v => `${money(v)} a month`);
    $('pay-explain').textContent = `You keep ${percent(p.net / values.gross * 100, 0)} of your pay. From a raise of €100 you would keep ${money(next)}.`;
    facts($('pay-facts'), [
      ['Income tax', money(p.tax)], ['Tax-free amount', money(p.allowance)], ['Sodra and health', money(p.social)], ...(values.saving ? [['Your pension fund', money(p.saved)]] : []), ['Employer pays', money(p.employer)],
      ...(values.children ? [['Child benefit a month', cents(p.childBenefit)], ['Tax back a year', money(p.childRefund)]] : []),
    ]);
    const levels = Array.from({ length: 10 }, (_, i) => data.minimumWage + i * 500);
    return () => splitChart($('pay-chart'), 'Where each monthly salary goes', levels, gross => { const r = rules.pay({ gross, relief: values.relief }); return { keep: r.net, social: r.social, tax: r.tax }; });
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

  topic('oldage', 'ltOldAge', { years: 15, units: 15, more: 20, gross: 2500, shift: '0' }, values => {
    const shift = Number(values.shift), ask = change => rules.oldAge({ ...values, shift, ...change }), p = ask({});
    $('oldage-results').hidden = !p;
    $('oldage-notice').textContent = p ? '' : `You need at least ${data.oldAge.minYears} years of service for an old-age pension.`;
    if (!p) return () => {};
    roll($('oldage-answer'), p.amount, v => `${money(v)} a month`);
    const missing = data.oldAge.required - p.service, after = p.later > p.amount ? `At pension age it goes back up to ${money(p.later)}.` : shift < 0 ? 'The cut stays for life.' : '';
    $('oldage-explain').textContent = [after, p.topUp >= 1 ? `Sodra could top it up by ${money(p.topUp)}${shift < 0 ? ' from pension age' : ''}, if you have no other pension.` : '',
      missing > 0 ? `You would be ${Number(missing.toFixed(1))} years short of the full ${data.oldAge.required} years of service.` : ''].filter(Boolean).join(' ');
    facts($('oldage-facts'), [['Basic part', cents(p.general)], ['Your own part', cents(p.own)], ['Units', p.points.toFixed(1)], ['Years of service', String(Number(p.service.toFixed(1)))]]);
    barList($('oldage-ways'), [-5, -3, -1, 0, 1, 3, 5].map(when => {
      const { amount } = ask({ shift: when }), years = Math.abs(when), name = when ? `${years} ${years === 1 ? 'year' : 'years'} ${when < 0 ? 'early' : 'later'}` : 'At pension age';
      return { name, value: amount, text: money(amount), on: when === shift };
    }));
    const labels = Array.from({ length: Math.max(10, Math.ceil(values.more) + 5) + 1 }, (_, i) => i), step = Math.ceil(labels.length / 8);
    return () => lineChart($('oldage-chart'), {
      title: 'Pension a month by years still worked', labels, xTitle: 'Years you will still work', formatX: String, formatY: money, xTicks: labels.filter(i => i % step === 0),
      series: [['At your pay', values.gross], ['At the average wage', data.averageWage]].map(([name, gross], i) => ({ name, slot: i + 1, values: labels.map(more => ask({ more, gross })?.amount ?? 0) })),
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

  topic('self', 'ltSelf', { income: 30000, method: 'flat', costs: 5000, children: 0, saving: false, covered: false }, values => {
    $('self-costs').hidden = values.method === 'flat';
    const ask = income => rules.selfEmployed({ income, costs: values.method === 'flat' ? null : Math.min(values.costs, income), saving: values.saving, children: values.children, covered: values.covered });
    const r = ask(values.income), paid = r.tax + r.social + r.health;
    roll($('self-answer'), r.kept, v => `${money(v)} a year`);
    $('self-explain').textContent = `That is ${money(r.kept / 12)} a month${values.method === 'real' ? ', after your costs' : ', before any costs you really have'}. Taxes take ${percent(values.income ? paid / values.income * 100 : 0, 1)} of your income.`;
    facts($('self-facts'), [['Taxed profit', money(r.profit)], ['Income tax', money(r.tax)], ['Sodra', money(r.social)], ['Health', money(r.health)], ...(values.children ? [['Saved for children', money(r.relief)]] : [])]);
    const levels = Array.from({ length: 10 }, (_, i) => (i + 1) * 10000);
    return () => splitChart($('self-chart'), 'Where each yearly income goes, with flat costs', levels, income => { const s = rules.selfEmployed({ income, covered: values.covered }); return { keep: s.kept, social: s.social + s.health, tax: s.tax }; });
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
