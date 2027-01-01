import { openFinance } from './finance.js';
import { lineChart, onResize } from './chart.js';
import { roll, wantsMotion } from './motion.js';
import { openRules } from './lithuania-rules.js';
import { latest, typicalMargin } from './rates.js';
import { openSums } from './sums.js';
import { $, bindForm, dataControls, el, getJson, money, monthName, percent, svg } from './ui.js';
import { barList, spark } from './visuals.js';
import { openModule } from './wasm.js';

async function startQuickLoan() {
  const [rates, countries, lithuania, finance] = await Promise.all([getJson('data/rates.json'), getJson('data/countries.json'), getJson('data/lithuania.json'), openFinance()]);
  const form = $('quick');
  form.elements.country.append(...countries.filter(c => rates.mortgages[c.code]).map(c => el('option', { value: c.code }, c.name)));
  const [period, euribor] = latest(rates, '6m');
  $('source').textContent = `6-month Euribor averaged ${percent(euribor)} in ${monthName(period)}. Source: European Central Bank.`;
  const sums = openSums(finance), rateWith = margin => sums.borrowing({ price: 0, down: 0, euribor, margin }).rate;
  drawCards(finance, rateWith(typicalMargin(finance, rates, 'LT')));
  const { homes } = openRules(lithuania, finance);
  const values = Array.from({ length: 51 }, (_, i) => i * 10000);
  spark($('art-lithuania'), { lines: [1, 2].map(owners => values.map(others => homes({ main: 0, others, owners, mainRate: 0.1 }).total)) });
  const loans = countries.filter(c => rates.mortgages[c.code]).map(c => ({ code: c.code, name: c.name, ...rates.mortgages[c.code] })).sort((a, b) => a.value - b.value);
  $('rates-note').textContent = `Averages for ${monthName(loans[0].period)}, lowest first. Your country is highlighted.`;
  const history = rates.euribor['6m'];
  const draw = () => lineChart($('euribor'), {
    title: '6-month Euribor by month', labels: history.map(row => row[0]), xTitle: '', formatX: p => (p.endsWith('-01') ? p.slice(0, 4) : monthName(p)), formatY: v => percent(v, v % 1 ? 2 : 0),
    xTicks: history.flatMap((row, i) => (row[0].endsWith('-01') ? [i] : [])), series: [{ name: 'Euribor', slot: 1, values: history.map(row => row[1]) }],
  });
  draw();
  onResize($('euribor'), draw);
  bindForm(form, 'home', { country: 'LT', amount: 120000, years: 25 }, values => {
    barList($('rates'), loans.map(c => ({ name: c.name, value: c.value, text: percent(c.value), on: c.code === values?.country })));
    if (!values) { $('payment').textContent = '…'; $('explain').textContent = 'Enter a loan of at least 1,000 € and 1 to 40 years.'; return; }
    const margin = typicalMargin(finance, rates, values.country), rate = rateWith(margin), months = values.years * 12;
    const loan = finance.loan({ principal: values.amount, months, rates: new Array(months).fill(rate) });
    roll($('payment'), loan.first, v => `${money(v)} a month`);
    $('explain').textContent = `At ${percent(rate)}: Euribor plus ${percent(margin)}, about what banks there add on average. Interest would come to ${money(loan.interest)} if Euribor stayed the same.`;
  });
}

/** Each card shows a real result from its tool, worked out with the tool's starting figures. */
function drawCards(finance, rate) {
  const flat = new Array(300).fill(rate);
  const loan = extra => { const { balances } = finance.loan({ principal: 127500, months: 300, rates: flat, extra }); return Array.from({ length: 26 }, (_, i) => balances[i * 12]); };
  spark($('art-loans'), { lines: [loan(0), loan(0).map((_, i) => 127500 * (1 - i / 25)), loan(150)] });
  const home = finance.rentOrBuy({ price: 150000, down: 22500, rate, loanYears: 25, buyingCost: 1.5, sellingCost: 3, upkeep: 1, rent: 650, rentGrowth: 3, growth: 3, investReturn: 5, years: 20 });
  spark($('art-buy'), { lines: [home.map(r => r.buy), home.map(r => r.rent)] });
  const { rows } = finance.invest({ initial: 1000, monthly: 200, raise: 3, years: 20, annualReturn: 7, fee: 0.5, tax: 15, inflation: 2.5 });
  spark($('art-invest'), { stack: [rows.map(r => r.paid), rows.map(() => 0), rows.map(r => r.value - r.paid)] });
  const call = years => Array.from({ length: 25 }, (_, i) => finance.option({ spot: 70 + i * 2.5, strike: 100, years, swing: 30, rate: 2, put: false }).price);
  spark($('art-options'), { lines: [call(0.001), call(0.5)] });
  const { bands } = finance.retirement({ age: 35, retireAt: 65, planTo: 90, savings: 10000, monthly: 300, spending: 1200, pension: 557, annualReturn: 6, swing: 11, inflation: 2.5 });
  spark($('art-retire'), { lines: [bands.map(b => b.middle)], band: [bands.map(b => b.low), bands.map(b => b.high)] });
  const list = [{ owed: 2000, rate: 20, minimum: 60 }, { owed: 5000, rate: 11, minimum: 120 }, { owed: 8000, rate: 6, minimum: 180 }];
  const pay = (extra, order) => finance.debts(list, extra, order).totals;
  const slow = pay(0, 'minimums'), fast = pay(300, 'rate');
  spark($('art-debts'), { lines: [slow.map((_, i) => fast[i] ?? 0), slow] });
  const grown = rate => Array.from({ length: 11 }, (_, i) => 100 * (1 + rate) ** i);
  spark($('art-tracker'), { stack: [[20, 22, 24, 30, 31, 36, 40], [10, 11, 15, 16, 20, 21, 24], [4, 6, 5, 9, 8, 12, 15]] });
  spark($('art-return'), { lines: [grown(0.09), grown(0.04)] });
  const sheet = (x, turn, kind) => svg('g', { transform: `translate(${x} 12) rotate(${turn} 22 30)`, class: 'sheet' },
    svg('rect', { width: 44, height: 60, rx: 4 }), ...[14, 24, 34].map(y => svg('path', { d: `M9 ${y}h${kind && y > 30 ? 16 : 26}` })));
  $('art-contract').replaceChildren(svg('svg', { viewBox: '0 0 240 84' }, sheet(70, -4, 1),
    svg('path', { d: 'M128 58c8-26 18-30 15-12s-9 16-2 4 12-12 11-3 6 6 11-2 8-4 8 1 8 3 15-3', fill: 'none', stroke: 'var(--s1)', 'stroke-width': 2, 'stroke-linecap': 'round' }), svg('path', { d: 'M126 66h66', stroke: 'var(--line)', 'stroke-width': 2 })));
  $('art-documents').replaceChildren(svg('svg', { viewBox: '0 0 240 84' }, sheet(48, -10, 1), sheet(98, 0, 0), sheet(148, 10, 1)));
}

async function startFilm() {
  const canvas = $('film'), { width, height } = canvas, count = width * height;
  const context = canvas.getContext('2d', { alpha: false });
  const run = await openModule(new URL('../drops/film.wasm', import.meta.url));
  // A drop that follows the pointer, in the film's own units: half the height from the centre is 1.
  const guest = { x: 1.2, y: 0, size: 0, toX: 1.2, toY: 0, toSize: 0 };
  const hero = canvas.parentElement;
  const aim = (event, size) => {
    const box = canvas.getBoundingClientRect(), unit = Math.max(box.width / width, box.height / height) * height / 2;
    guest.toX = (event.clientX - box.left - box.width / 2) / unit;
    guest.toY = (event.clientY - box.top - box.height / 2) / unit;
    if (guest.size < 0.02) { guest.x = guest.toX; guest.y = guest.toY; }
    guest.toSize = size;
  };
  hero.addEventListener('pointermove', event => aim(event, 0.2));
  hero.addEventListener('pointerdown', event => { aim(event, 0.2); guest.size = 0.42; });
  hero.addEventListener('pointerleave', () => { guest.toSize = 0; });

  const draw = seconds => run((film, heap) => {
    const pixels = heap.room(Uint32Array, count);
    if (!film.film_render_with(seconds, width, height, guest.x, guest.y, guest.size, ...pixels.slice)) throw new Error('Frame not drawn');
    const bytes = pixels.view(count);
    context.putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer, bytes.byteOffset, count * 4), width, height), 0, 0);
  });

  let wanted = wantsMotion(), visible = true, running = false, now = 1, last = 0;
  const tick = stamp => {
    running = wanted && visible;
    if (!running) return;
    // 30 frames a second is smooth enough for a slow background and leaves the battery alone.
    if (stamp - last >= 32) {
      now = (now + Math.min(stamp - last, 100) / 1000) % 8;
      last = stamp;
      guest.x += (guest.toX - guest.x) * 0.16;
      guest.y += (guest.toY - guest.y) * 0.16;
      guest.size += (guest.toSize - guest.size) * 0.12;
      draw(now);
    }
    requestAnimationFrame(tick);
  };
  const update = () => {
    $('motion').textContent = wanted ? 'Pause the background' : 'Play the background';
    if (wanted && visible && !running) { running = true; requestAnimationFrame(tick); }
  };
  draw(now);
  $('motion').hidden = false;
  $('motion').addEventListener('click', () => { wanted = !wanted; update(); });
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
  update();
}

dataControls();
// The film is decoration: without it the page still works.
startFilm().catch(error => console.warn('Film not shown:', error));
startQuickLoan().catch(error => {
  console.error(error);
  $('source').textContent = 'The rates could not be loaded. Reload the page to try again.';
});
