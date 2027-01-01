import { lineChart, onResize } from './chart.js';
import { openFinance } from './finance.js';
import { openRules } from './lithuania-rules.js';
import { roll } from './motion.js';
import { CHOICES, openOptions } from './options-rules.js';
import { $, bindForm, dataControls, facts, getJson, money, percent, row } from './ui.js';
import { heatGrid } from './visuals.js';

const cents = value => value.toLocaleString('en-IE', { style: 'currency', currency: 'EUR' });
const limit = value => (value <= 0 ? 'Nothing' : Number.isFinite(value) ? money(value) : 'No limit');

dataControls();
try {
  const [data, finance] = await Promise.all([getJson('data/lithuania.json'), openFinance()]);
  const { profit, outcome } = openOptions(finance.option), rules = openRules(data, finance.banded);
  let redraw = () => {};

  const show = values => {
    $('results').hidden = !values;
    $('notice').textContent = values ? '' : 'Check the fields marked in red.';
    if (!values) return;
    const v = { ...values, contracts: Number(values.contracts), size: Number(values.size) }, { side, put } = CHOICES[v.choice], years = v.days / 365;
    const o = outcome(v), quote = { spot: v.spot, strike: v.strike, years, rate: v.rate, put };
    const fair = finance.option({ ...quote, swing: v.swing }).price, implied = finance.impliedSwing({ ...quote, price: v.premium });
    const many = Math.round(o.chance * 100), chance = many === 0 ? 'under 1' : many === 100 ? 'over 99' : many;

    if (o.even) roll($('even'), o.even, x => `${cents(x)} to break even`);
    else $('even').textContent = o.chance ? 'Always a profit' : 'Always a loss';
    $('explain').textContent = o.even
      ? `You gain if the share ends ${o.rises ? 'above' : 'below'} that on the last day. If it moves as much as you expect, that happens about ${chance} times in 100.`
      : `That is at any share price on the last day. Check the option\u2019s price: ${o.chance ? 'offers like this do not last' : 'it costs more than it can pay'}.`;
    facts($('facts'), [
      ['Most you can lose', limit(-o.worst)], ['Most you can gain', limit(o.most)], ['Money you need', money(Math.max(0, o.needed))],
      ['Fair price, for a share', cents(fair)], ['The price expects moves of', implied ? `${percent(implied, 1)} a year` : 'Not possible'],
    ]);
    $('fair').textContent = Math.abs(fair - v.premium) < 0.005 ? 'The option costs what it is worth, if you are right about how much the share moves.'
      : `If you are right about how much the share moves, the option is ${v.premium > fair ? 'dear' : 'cheap'}: ${cents(Math.abs(v.premium - fair))} ${v.premium > fair ? 'above' : 'below'} its fair price. That is ${(v.premium > fair) === (side < 0) ? 'good' : 'bad'} for you, because you ${side > 0 ? 'buy' : 'sell'} it.`;

    const levels = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3].map(f => v.spot * f), left = [...new Set([1, 2 / 3, 1 / 3, 0].map(f => Math.round(v.days * f)))];
    heatGrid($('grid'), {
      corner: 'Share price', rows: levels, columns: left, diverging: true, value: (at, days) => profit(v, at, days / 365), format: money,
      rowName: cents, columnName: days => (days === 0 ? 'Last day' : days === v.days ? 'Today' : `${days} days left`), isNow: (at, days) => at === v.spot && days === v.days,
    });
    $('tax').replaceChildren(...levels.map(at => {
      const made = profit(v, at), tax = rules.shares({ gain: made, held: 'short' }).plain;
      return row(cents(at), money(made), money(tax), money(made - tax));
    }));

    redraw = () => {
      const prices = Array.from({ length: 121 }, (_, i) => v.spot * (0.4 + i * 0.01));
      lineChart($('chart'), {
        title: 'Profit by share price', labels: prices, xTitle: 'Share price', formatX: cents, formatY: money, xTicks: [0, 20, 40, 60, 80, 100, 120],
        series: [{ name: 'On the last day', slot: 1, values: prices.map(at => profit(v, at)) }, { name: 'Halfway there', slot: 2, values: prices.map(at => profit(v, at, years / 2)) }],
      });
    };
    redraw();
  };

  bindForm($('form'), 'options', { choice: 'call', spot: 100, strike: 100, premium: 6, days: 90, contracts: 1, size: 100, swing: 30, rate: 2, fees: 2 }, show);
  onResize($('chart'), () => redraw());
} catch (error) {
  console.error(error);
  $('source').textContent = 'The calculator could not start. Reload the page, or try a newer browser.';
}
