import { openFinance } from './finance.js';
import { roll } from './motion.js';
import { oldReturn } from './store.js';
import { openSums } from './sums.js';
import { $, bindForm, dataControls, facts, money, percent } from './ui.js';
import { barList } from './visuals.js';

const RATES = [0, 2, 4, 7, 10];

dataControls();
try {
  const { moneyReturn } = openSums(await openFinance());
  bindForm($('form'), 'return', { initial: 10000, added: 2000, final: 15000, length: 2, unit: 'years', inflation: 2.5, ...oldReturn() }, values => {
    const { paid, time, yearly, gain, part, real, at } = values ? moneyReturn(values, RATES) : { paid: 0 };
    $('results').hidden = !(paid > 0);
    $('notice').textContent = !values ? 'Check the fields marked in red.' : paid > 0 ? '' : 'Enter what you put in.';
    if (!(paid > 0)) return;
    if (yearly === null) { $('answer').textContent = 'Too short or too large to say'; $('explain').textContent = ''; $('facts').replaceChildren(); $('compare').hidden = true; return; }
    $('compare').hidden = false;
    roll($('answer'), yearly, v => `${percent(v, 1)} a year`);
    $('explain').textContent = `You put in ${money(paid)} and ${gain >= 0 ? 'gained' : 'lost'} ${money(Math.abs(gain))}, which is ${percent(Math.abs(part), 1)} in all.${time < 1 ? ' This was less than a year, so the yearly number only shows the pace, not what to expect.' : ''}`;
    facts($('facts'), [['Gain', money(gain)], ['In all', percent(part, 1)], ['A year after inflation', percent(real, 1)]]);
    barList($('others'), [...RATES.map((rate, i) => [`At ${rate}% a year`, at[i]]), ['Yours', values.final]].sort((a, b) => a[1] - b[1]).map(([name, value]) => ({ name, value, text: money(value), on: name === 'Yours' })));
  });
} catch (error) {
  console.error(error);
  $('source').textContent = 'The calculator could not start. Reload the page, or try a newer browser.';
}
