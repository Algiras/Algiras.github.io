import { lineChart, onResize } from './chart.js';
import { openFinance } from './finance.js';
import { $, bindForm, dataControls, duration, el, facts, getJson, money, monthName, percent } from './ui.js';
import { heatGrid } from './visuals.js';

dataControls();
try {
  const [rates, countries, finance] = await Promise.all([getJson('data/rates.json'), getJson('data/countries.json'), openFinance()]);
  const form = $('form');
  const offered = countries.filter(c => rates.mortgages[c.code]);
  form.elements.country.append(...offered.map(c => el('option', { value: c.code }, c.name)));
  const typical = country => ({ rate: Number(rates.mortgages[country].value.toFixed(2)) });
  let redraw = () => {};

  const show = (values, changed) => {
    if (changed === 'country' && values) { bound.set(typical(values.country)); return; }
    const possible = values && values.down <= values.price;
    $('results').hidden = !possible;
    $('notice').textContent = !values ? 'Check the fields marked in red.' : possible ? '' : 'Your own money is more than the price. Lower it to the price or less.';
    if (!possible) return;

    const average = rates.mortgages[values.country];
    $('source').textContent = `New home loans in ${offered.find(c => c.code === values.country).name} averaged ${percent(average.value)} in ${monthName(average.period)}. Source: European Central Bank.`;
    const rows = finance.rentOrBuy(values), end = rows.at(-1), ahead = end.buy - end.rent;
    const even = rows.findIndex((r, i) => i > 0 && r.buy >= r.rent);
    $('answer').textContent = Math.abs(ahead) < 1000 ? 'About the same' : ahead > 0 ? 'Buying wins' : 'Renting wins';
    $('explain').textContent = `After ${values.years} ${values.years === 1 ? 'year' : 'years'} you would be ${money(Math.abs(ahead))} better off ${ahead > 0 ? 'buying' : 'renting and investing the difference'}.`;
    const months = values.loanYears * 12, principal = values.price - values.down;
    const loan = principal > 0 ? finance.loan({ principal, months, rates: new Array(months).fill(values.rate) }).first : 0;
    facts($('facts'), [
      ['Owning costs at first', `${money(loan + values.price * values.upkeep / 1200)} a month`], ['Rent at first', `${money(values.rent)} a month`],
      ['Buying catches up', even < 0 ? 'Not in this time' : `In year ${even}`],
    ]);
    heatGrid($('grid'), {
      corner: 'Prices rise', rows: [-3, -1.5, 0, 1.5, 3].map(d => Number((values.growth + d).toFixed(2))), columns: [...new Set([3, 5, 10, 15, 20, 30, values.years])].sort((a, b) => a - b),
      value: (growth, years) => { const last = finance.rentOrBuy({ ...values, growth, years }).at(-1); return last.buy - last.rent; },
      format: money, diverging: true, rowName: v => `${percent(v, 1)} a year`, columnName: y => duration(y * 12), isNow: (growth, years) => growth === values.growth && years === values.years,
    });

    redraw = () => {
      const years = rows.map((_, i) => i), step = Math.max(1, Math.ceil(values.years / 10));
      lineChart($('wealth'), {
        title: 'What you would own by year', labels: years, xTitle: 'Year', formatX: String, formatY: money, xTicks: years.filter(y => y % step === 0),
        series: [{ name: 'Buying', slot: 1, values: rows.map(r => r.buy) }, { name: 'Renting', slot: 2, values: rows.map(r => r.rent) }],
      });
    };
    redraw();
  };

  const bound = bindForm(form, 'buy', {
    country: 'LT', price: 150000, down: 22500, ...typical('LT'), loanYears: 25, buyingCost: 1.5, sellingCost: 3, upkeep: 1,
    rent: 650, rentGrowth: 3, growth: 3, investReturn: 5, years: 10,
  }, show);
  onResize($('wealth'), () => redraw());
} catch (error) {
  console.error(error);
  $('source').textContent = 'The calculator could not start. Reload the page, or try a newer browser.';
}
