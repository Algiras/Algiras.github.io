import { lineChart, onResize } from './chart.js';
import { openFinance } from './finance.js';
import { openSums } from './sums.js';
import { $, bindForm, bindRows, dataControls, duration, facts, money, percent, row } from './ui.js';
import { barList } from './visuals.js';

const WAYS = { rate: 'Highest rate first', size: 'Smallest debt first', minimums: 'Only the minimums' };
const ends = plan => (plan.months ? duration(plan.months) : 'Never');

dataControls();
try {
  const finance = await openFinance(), sums = openSums(finance);
  let redraw = () => {};

  const show = values => {
    const list = values ? Array.from({ length: Number(values.count) }, (_, i) => i + 1).filter(i => values[`owed${i}`] > 0).map(i => ({ name: values[`name${i}`].trim() || `Debt ${i}`, owed: values[`owed${i}`], rate: values[`rate${i}`], minimum: values[`minimum${i}`] })) : [];
    const plans = list.length ? Object.fromEntries(Object.keys(WAYS).map(order => [order, finance.debts(list, values.extra, order)])) : null;
    const best = plans?.rate;
    $('results').hidden = !best?.months;
    $('notice').textContent = !values ? 'Check the fields marked in red.' : !list.length ? 'Enter at least one debt.'
      : !best.months ? 'These payments never clear the debts, because the interest grows as fast as you pay. Try more extra money each month.' : '';
    if (!best?.months) return;

    const { monthly, sizeMore, saved } = sums.debtFacts(plans, list, values.extra), sameCost = sizeMore < 1;
    const first = list.reduce((a, b) => (b.rate > a.rate ? b : a));
    $('answer').textContent = list.length === 1 ? `Free in ${duration(best.months)}` : `${first.name} first`;
    $('explain').textContent = `${list.length === 1 ? '' : `It has the highest rate, ${percent(first.rate)}. `}Paying ${money(monthly)} a month, you owe nothing in ${duration(best.months)}.${list.length === 1 ? '' : sameCost ? ' Paying the smallest debt first costs about the same here, so choose whichever keeps you going.' : ` Paying the smallest debt first costs ${money(sizeMore)} more, but the first debt is gone sooner.`}`;
    const least = plans.minimums;
    facts($('facts'), [
      ['You owe today', money(best.totals[0])], ['Interest still to pay', money(best.interest)],
      ['Saved against minimums', least.months ? money(saved) : 'Everything: they never end'],
    ]);

    $('timeline-note').textContent = `Paying the highest rate first. The longest bar is ${duration(best.months)}.`;
    barList($('timeline'), list.map((d, i) => ({ name: d.name, value: best.cleared[i], text: duration(best.cleared[i]), on: d === first })));
    $('ways').replaceChildren(...Object.entries(WAYS).map(([order, name]) => row(name, ends(plans[order]), plans[order].months ? money(plans[order].interest) : 'No end')));
    barList($('extras'), [...new Set([0, 50, 100, 200, 400, values.extra])].sort((a, b) => a - b).map(extra => {
      const plan = finance.debts(list, extra, 'rate');
      return { name: `${money(extra)} extra${extra === values.extra ? ' (yours)' : ''}`, value: plan.months || 600, text: ends(plan), on: extra === values.extra };
    }));

    redraw = () => {
      const length = Math.min(600, Math.max(...Object.values(plans).map(p => p.months || 600)));
      const labels = Array.from({ length: length + 1 }, (_, i) => i), step = [1, 3, 6, 12, 24, 60, 120].find(s => length / s <= 10);
      lineChart($('owed'), {
        title: 'All debts together by month', labels, xTitle: 'Month', formatX: String, formatY: money, xTicks: labels.filter(m => m % step === 0),
        series: Object.entries(WAYS).map(([order, name], i) => ({ name, slot: [1, 3, 2][i], values: labels.map(m => plans[order].totals[m] ?? NaN) })),
      });
    };
    redraw();
  };

  const debt = (i, name, owed, rate, minimum) => ({ [`name${i}`]: name, [`owed${i}`]: owed, [`rate${i}`]: rate, [`minimum${i}`]: minimum });
  const none = Object.assign({}, ...Array.from({ length: 10 }, (_, i) => debt(i + 1, '', 0, 0, 0)));
  // Older links and saved numbers have five rows and no count.
  const upgrade = values => {
    const rows = Object.entries(values).filter(([name, value]) => /^owed\d+$/.test(name) && Number(value) > 0).map(([name]) => Number(name.slice(4)));
    return 'count' in values || !rows.length ? values : { ...values, count: Math.max(...rows) };
  };
  const bound = bindForm($('form'), 'debts', { ...none, ...debt(1, 'Credit card', 4000, 20, 120), ...debt(2, 'Consumer loan', 2500, 11, 70), ...debt(3, 'Car loan', 8000, 6, 180), count: 3, extra: 100 }, show, upgrade);
  bindRows($('form'), bound, i => debt(i, '', 0, 0, 0));
  onResize($('owed'), () => redraw());
} catch (error) {
  console.error(error);
  $('source').textContent = 'The planner could not start. Reload the page, or try a newer browser.';
}
