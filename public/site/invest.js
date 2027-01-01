import { lineChart, onResize } from './chart.js';
import { openFinance } from './finance.js';
import { roll } from './motion.js';
import { openSums } from './sums.js';
import { $, bindForm, dataControls, duration, facts, money, percent } from './ui.js';
import { barList, heatGrid } from './visuals.js';

dataControls();
try {
  const finance = await openFinance(), sums = openSums(finance);
  let redraw = () => {};

  const show = values => {
    $('results').hidden = !values;
    $('notice').textContent = values ? '' : 'Check the fields marked in red.';
    if (!values) return;

    const plan = finance.invest(values);
    roll($('kept'), plan.kept, money);
    $('explain').textContent = `That is what you keep after ${duration(values.years * 12)} and ${money(plan.tax)} of tax. It would buy what ${money(plan.today)} buys today.`;
    const { reached, growth } = sums.investingFacts(values.goal, plan.rows);
    facts($('facts'), [
      ['You put in', money(plan.paid)], ['Lost to fees', money(plan.fees)],
      [`${money(values.goal)} before tax`, reached === null ? 'Not in this time' : reached === 0 ? 'Already there' : `In year ${reached}`],
    ]);

    const fees = [...new Set([0.2, 1, 2, values.fee])].sort((a, b) => a - b);
    barList($('fees'), fees.map(fee => {
      const { kept } = finance.invest({ ...values, fee });
      return { name: `${percent(fee)}${fee === values.fee ? ' (yours)' : ''}`, value: kept, text: money(kept), on: fee === values.fee };
    }));
    heatGrid($('grid'), {
      corner: 'Every month', rows: [...new Set([0.5, 1, 1.5, 2, 3].map(f => Math.round((values.monthly || 100) * f)))],
      columns: [...new Set([-10, -5, 0, 5, 10].map(d => values.years + d))].filter(y => y > 0 && y <= 60),
      value: (monthly, years) => finance.invest({ ...values, monthly, years }).today, format: money,
      rowName: money, columnName: y => duration(y * 12), isNow: (monthly, years) => monthly === values.monthly && years === values.years,
    });

    redraw = () => {
      const years = plan.rows.map((_, i) => i), step = Math.max(1, Math.ceil(values.years / 10));
      const paid = plan.rows.map(r => r.paid);
      // Bars cannot show a loss, so those plans are drawn as lines.
      const loses = growth.some(v => v < -0.01);
      lineChart($('growth'), {
        title: 'Value by year before tax', labels: years, xTitle: 'Year', formatX: String, formatY: money, xTicks: years.filter(y => y % step === 0), stacked: !loses,
        series: [{ name: 'You put in', slot: 1, values: paid }, loses ? { name: 'Value', slot: 2, values: plan.rows.map(r => r.value) } : { name: 'Growth', slot: 3, values: growth.map(v => Math.max(0, v)) }],
      });
    };
    redraw();
  };

  bindForm($('form'), 'invest', { initial: 1000, monthly: 200, raise: 3, years: 20, annualReturn: 7, fee: 0.5, tax: 15, inflation: 2.5, goal: 100000 }, show);
  onResize($('growth'), () => redraw());
} catch (error) {
  console.error(error);
  $('source').textContent = 'The calculator could not start. Reload the page, or try a newer browser.';
}
