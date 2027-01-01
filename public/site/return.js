import { openFinance } from './finance.js';
import { paymentsIn } from './holdings.js';
import { roll } from './motion.js';
import { oldReturn } from './store.js';
import { $, bindForm, dataControls, facts, money, percent } from './ui.js';
import { barList } from './visuals.js';

const PER_YEAR = { years: 1, months: 12, days: 365.25 };

dataControls();
try {
  const finance = await openFinance();
  bindForm($('form'), 'return', { initial: 10000, added: 2000, final: 15000, length: 2, unit: 'years', inflation: 2.5, ...oldReturn() }, values => {
    const paid = values ? values.initial + values.added : 0, time = values ? values.length / PER_YEAR[values.unit] : 0;
    $('results').hidden = !(paid > 0);
    $('notice').textContent = !values ? 'Check the fields marked in red.' : paid > 0 ? '' : 'Enter what you put in.';
    if (!(paid > 0)) return;
    const put = paymentsIn({ ...values, time }), yearly = finance.yearlyReturn([...put, [values.final, time]]), gain = values.final - paid;
    if (yearly === null) { $('answer').textContent = 'Too short or too large to say'; $('explain').textContent = ''; $('facts').replaceChildren(); $('compare').hidden = true; return; }
    $('compare').hidden = false;
    roll($('answer'), yearly, v => `${percent(v, 1)} a year`);
    $('explain').textContent = `You put in ${money(paid)} and ${gain >= 0 ? 'gained' : 'lost'} ${money(Math.abs(gain))}, which is ${percent(Math.abs(gain) / paid * 100, 1)} in all.${time < 1 ? ' This was less than a year, so the yearly number only shows the pace, not what to expect.' : ''}`;
    facts($('facts'), [['Gain', money(gain)], ['In all', percent(gain / paid * 100, 1)], ['A year after inflation', percent(((1 + yearly / 100) / (1 + values.inflation / 100) - 1) * 100, 1)]]);
    const at = rate => put.reduce((sum, [amount, when]) => sum - amount * (1 + rate / 100) ** (time - when), 0);
    barList($('others'), [...[0, 2, 4, 7, 10].map(rate => [`At ${rate}% a year`, at(rate)]), ['Yours', values.final]].sort((a, b) => a[1] - b[1]).map(([name, value]) => ({ name, value, text: money(value), on: name === 'Yours' })));
  });
} catch (error) {
  console.error(error);
  $('source').textContent = 'The calculator could not start. Reload the page, or try a newer browser.';
}
