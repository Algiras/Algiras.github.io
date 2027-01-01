import { openFinance } from './finance.js';
import { addUp, cleanHolding, CURRENCIES, fromOld, toCsv, TYPES } from './holdings.js';
import { roll } from './motion.js';
import { load, loadHoldings, save, saveHoldings } from './store.js';
import { $, dataControls, download, el, facts, money, percent } from './ui.js';
import { barList } from './visuals.js';

const today = new Date().toISOString().slice(0, 10);
const signed = value => `${value > 0 ? '+' : ''}${money(value)}`;

dataControls();
try {
  const finance = await openFinance(), form = $('form'), fields = form.elements;
  let list = loadHoldings(), rates = load('rates'), editing = null;
  fields.type.append(...Object.entries(TYPES).map(([value, name]) => el('option', { value }, name)));
  fields.currency.append(...CURRENCIES.map(code => el('option', { value: code }, code)));
  fields.date.max = fields.end.max = today;

  const write = h => {
    for (const field of fields) if (field.name) { if (field.type === 'checkbox') field.checked = h[field.name] === true; else field.value = h[field.name] ?? ''; }
    $('sold-on').hidden = !h.sold;
  };
  const edit = h => {
    editing = h?.id ?? null;
    write(h ?? { type: 'Fund', currency: 'EUR', date: today, fees: 0, income: 0 });
    $('form-title').textContent = h ? `Change ${h.name}` : 'Add an investment';
    $('add').textContent = h ? 'Save the change' : 'Add it';
    $('cancel').hidden = !h;
  };
  const keep = next => {
    list = next;
    $('notice').textContent = saveHoldings(list) ? '' : 'This browser is not letting the page save your list.';
    show();
  };

  const show = () => {
    const used = [...new Set(list.map(h => h.currency))].filter(code => code !== 'EUR');
    $('rates').hidden = !used.length;
    if ($('rate-fields').dataset.for !== used.join()) {
      $('rate-fields').dataset.for = used.join();
      $('rate-fields').replaceChildren(...used.map(code => el('label', {}, `1 ${code} in euros `, el('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: rates[code], oninput: event => {
        rates = { ...rates, [code]: event.target.valueAsNumber || 0 };
        save('rates', rates);
        show();
      } }))));
    }
    $('empty').hidden = list.length > 0;
    $('results').hidden = !list.length;
    if (!list.length) return;
    const t = addUp(list, rates, today, finance.yearlyReturn), gain = t.worth - t.cost;
    roll($('answer'), t.value, v => `${money(v)} now`);
    $('explain').textContent = [t.cost > 0 ? `You ${gain >= 0 ? 'gained' : 'lost'} ${money(Math.abs(gain))}, which is ${percent(Math.abs(gain) / t.cost * 100, 1)} of what you put in.` : '',
      t.missing.length ? `Add the price of ${t.missing.join(' and ')} in euros to count the rest.` : ''].filter(Boolean).join(' ');
    facts($('facts'), [['Put in, with fees', money(t.cost)], ['Dividends and interest', money(t.income)], ['Fees', money(t.fees)], ['Return a year', t.yearly === null ? 'After a year' : percent(t.yearly, 1)]]);
    const bars = (rows, name) => rows.map(([key, value]) => ({ name: name(key), value, text: `${money(value)}, ${percent(value / (t.value || 1) * 100, 0)}` }));
    barList($('by-type'), bars(t.byType, key => TYPES[key]));
    barList($('by-platform'), bars(t.byPlatform, key => key || 'No platform given'));
    $('list').replaceChildren(...list.map(h => {
      const r = t.rows.find(row => row.id === h.id), local = value => value.toLocaleString('en-IE', { style: 'currency', currency: h.currency, maximumFractionDigits: h.currency === 'BTC' || h.currency === 'ETH' ? 6 : 0 });
      return el('tr', {}, el('th', { scope: 'row' }, h.name, el('div', { class: 'small soft' }, [TYPES[h.type], h.platform, h.sold ? 'sold' : ''].filter(Boolean).join(', '))),
        el('td', {}, local(h.paid + h.fees)), el('td', {}, local(h.value + h.income)), el('td', {}, r ? signed(r.gain) : '–'), el('td', {}, r?.yearly == null ? '–' : percent(r.yearly, 1)),
        el('td', {}, el('button', { type: 'button', 'aria-label': `Change ${h.name}`, onclick: () => { edit(h); form.scrollIntoView({ block: 'nearest' }); fields.name.focus(); } }, 'Change'), ' ',
          el('button', { type: 'button', 'aria-label': `Remove ${h.name}`, onclick: () => { if (confirm(`Remove ${h.name} from your list?`)) { if (editing === h.id) edit(null); keep(list.filter(x => x.id !== h.id)); } } }, 'Remove')));
    }));
  };

  fields.sold.addEventListener('change', () => { $('sold-on').hidden = !fields.sold.checked; if (fields.sold.checked && !fields.end.value) fields.end.value = today; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const h = cleanHolding({ ...Object.fromEntries([...fields].filter(f => f.name).map(f => [f.name, f.type === 'checkbox' ? f.checked : f.value])), id: editing ?? crypto.randomUUID() });
    if (!h) { $('notice').textContent = 'Give it a name.'; return; }
    if (h.sold && h.end && h.end < h.date) { $('notice').textContent = 'It was sold before it was bought. Check the dates.'; return; }
    const next = editing ? list.map(x => (x.id === editing ? h : x)) : [...list, h];
    edit(null);
    keep(next);
  });
  $('cancel').addEventListener('click', () => edit(null));
  $('csv').addEventListener('click', () => download('investments.csv', `\ufeff${toCsv(list)}`, 'text/csv'));
  $('open-old').addEventListener('click', () => $('old-file').click());
  $('old-file').addEventListener('change', async () => {
    const file = $('old-file').files[0];
    let found = null;
    try { found = fromOld(JSON.parse(await file.text())); } catch { /* not JSON */ }
    $('old-file').value = '';
    if (!found) { $('notice').textContent = 'That file is not from the old tracker. Nothing changed.'; return; }
    const known = new Set(list.map(h => h.id)), fresh = found.filter(h => !known.has(h.id));
    keep([...list, ...fresh]);
    $('notice').textContent = `Added ${fresh.length} of ${found.length}. ${fresh.length < found.length ? 'The others were already in your list.' : ''}`.trim();
  });
  edit(null);
  show();
} catch (error) {
  console.error(error);
  $('source').textContent = 'The tracker could not start. Reload the page, or try a newer browser.';
}
