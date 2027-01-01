import { lineChart, onResize } from './chart.js';
import { openFinance } from './finance.js';
import { roll } from './motion.js';
import { $, bindForm, dataControls, el, facts, getJson, money, percent, row } from './ui.js';
import { heatGrid } from './visuals.js';

const outOf100 = chance => {
  const n = Math.round(chance * 100);
  return n === 100 && chance < 1 ? 'over 99 in 100' : n === 0 && chance > 0 ? 'under 1 in 100' : `${n} in 100`;
};

dataControls();
try {
  const [countries, finance] = await Promise.all([getJson('data/countries.json'), openFinance()]);
  const form = $('form');
  form.elements.country.append(...countries.map(c => el('option', { value: c.code }, c.name)));
  const find = code => countries.find(c => c.code === code);
  const figures = code => ({ pension: find(code).pension, inflation: find(code).inflation });
  const dots = Array.from({ length: 100 }, (_, i) => el('i', { style: `--i: ${i}` }));
  $('futures').append(...dots);
  let redraw = () => {};

  const show = (values, changed) => {
    if (changed === 'country' && values) { bound.set(figures(values.country)); return; }
    const possible = values && values.planTo > values.age && values.planTo > values.retireAt;
    $('results').hidden = !possible;
    $('notice').textContent = !values ? 'Check the fields marked in red.' : !possible ? 'The plan has to end after you retire.' : '';
    if (!possible) return;

    const c = find(values.country);
    $('source').textContent = `In ${c.name} the average old-age pension was ${money(c.pension)} a month before tax (${c.pensionYear}), prices rose ${percent(c.inflation, 1)} a year (${c.inflationYears}), and people aged 65 live to ${Math.round(65 + c.lifeAt65)} on average. Calculated from Eurostat figures.`;

    const plan = finance.retirement(values);
    roll($('chance'), plan.chance, outOf100);
    const lasting = Math.round(plan.chance * 100);
    dots.forEach((dot, i) => dot.classList.toggle('on', i < lasting));
    $('explain').textContent = `That is how many simulated futures end with money left at ${values.planTo}, spending ${money(values.spending)} a month.`;
    facts($('facts'), [
      ['Spending that lasts in 90 of 100', `${money(plan.safeSpending)} a month`],
      [`Middle outcome at ${Math.max(values.retireAt, values.age)}`, money(plan.atRetirement)],
    ]);

    const working = values.retireAt > values.age;
    const changes = [
      ['Your plan', {}],
      ...(working ? [[`Save ${money(100)} more a month`, { monthly: values.monthly + 100 }]] : []),
      ...(values.retireAt + 2 < values.planTo && working ? [['Retire two years later', { retireAt: values.retireAt + 2 }]] : []),
      ...(values.spending >= 100 ? [[`Spend ${money(100)} less a month`, { spending: values.spending - 100 }]] : []),
      ['Returns one point lower', { annualReturn: values.annualReturn - 1 }],
    ];
    $('changes').replaceChildren(...changes.map(([name, change]) => {
      const result = finance.retirement({ ...values, ...change });
      return row(name, outOf100(result.chance));
    }));

    const retireAges = [-5, -2, 0, 2, 5].map(d => values.retireAt + d).filter(age => age > values.age && age < values.planTo);
    $('grid-part').hidden = retireAges.length < 2;
    if (retireAges.length > 1) heatGrid($('grid'), {
      corner: 'Saving a month', rows: [...new Set([0, 0.5, 1, 1.5, 2].map(f => Math.round((values.monthly || 200) * f)))], columns: retireAges,
      value: (monthly, retireAt) => finance.retirement({ ...values, monthly, retireAt }, 1000).chance, format: v => String(Math.round(v * 100)),
      rowName: money, columnName: age => `Retire at ${age}`, isNow: (monthly, age) => monthly === values.monthly && age === values.retireAt,
    });

    redraw = () => {
      const ages = plan.bands.map(b => b.age), step = Math.max(1, Math.round(ages.length / 10));
      lineChart($('savings-chart'), {
        title: 'Savings by age in today\'s prices', labels: ages, xTitle: 'Age', formatX: String, formatY: money,
        xTicks: ages.flatMap((age, i) => (i % step === 0 ? [i] : [])),
        series: [{ name: 'Middle outcome', slot: 1, values: plan.bands.map(b => b.middle) }],
        band: { name: '8 of 10 futures', low: plan.bands.map(b => b.low), high: plan.bands.map(b => b.high) },
      });
    };
    redraw();
  };

  const bound = bindForm(form, 'retire', {
    country: 'LT', age: 35, retireAt: 65, planTo: 90, savings: 10000, monthly: 300, spending: 1200, annualReturn: 6, swing: 11, ...figures('LT'),
  }, show);
  onResize($('savings-chart'), () => redraw());
} catch (error) {
  console.error(error);
  $('source').textContent = 'The planner could not start. Reload the page, or try a newer browser.';
}
