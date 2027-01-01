import { analytics, track } from './analytics.js';
import { sharedValues, shareMenu } from './share.js';
import { backup, erase, load, restore, save } from './store.js';

export const $ = id => document.getElementById(id);

/** Creates an element. Text is always set as text, never as HTML. */
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (value !== false && value != null) node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children);
  return node;
}

export function svg(tag, attributes, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** A table row: its heading, then its cells. */
export const row = (head, ...cells) => el('tr', {}, el('th', { scope: 'row' }, head), ...cells.map(cell => el('td', {}, cell)));

/** Fills a list of named figures. */
export const facts = (target, pairs) => target.replaceChildren(...pairs.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value))));

const euro = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
export const money = value => euro.format(Math.round(value) || 0);
export const percent = (value, digits = 2) => `${value.toFixed(digits)}%`;
export const duration = months => {
  const years = Math.floor(months / 12), rest = months % 12;
  return [years && `${years} ${years === 1 ? 'year' : 'years'}`, rest && `${rest} ${rest === 1 ? 'month' : 'months'}`].filter(Boolean).join(' ') || 'now';
};
export const monthName = period => new Date(`${period}-01T00:00:00Z`).toLocaleDateString('en-IE', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Leaves out the empty rows of a form that counts its rows, to keep links short. */
const usedRows = values => ('count' in values ? Object.fromEntries(Object.entries(values).filter(([name]) => !(Number(name.match(/\d+$/)?.[0]) > Number(values.count)))) : values);

export async function getJson(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

export function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Connects a form to saved values. Calls `onChange(values, changedName)` now and on every edit.
 * `upgrade` turns values saved or shared by an older form into today's.
 */
export function bindForm(form, section, defaults, onChange, upgrade = values => values) {
  const fields = [...form.elements].filter(field => field.name);
  const topic = form.closest('.topic');
  const inLink = () => {
    const found = Object.entries(upgrade(sharedValues(location.hash, topic?.id) ?? {})).filter(([name]) => name in defaults);
    return found.length ? Object.fromEntries(found) : null;
  };
  let shared = inLink();
  const offer = shareMenu(form);
  let used = false;
  const write = values => {
    for (const field of fields) {
      if (!(field.name in values)) continue;
      if (field.type === 'checkbox') field.checked = values[field.name] === true;
      else field.value = values[field.name];
    }
  };
  const read = () => Object.fromEntries(fields.map(field => [field.name,
    field.type === 'checkbox' ? field.checked : field.type === 'number' ? field.valueAsNumber : field.value]));
  const update = changed => {
    const bad = fields.filter(field => !field.checkValidity());
    for (const field of fields) field.toggleAttribute('aria-invalid', bad.includes(field));
    const values = read();
    if (!bad.length) offer(usedRows(values));
    if (changed && !used) { used = true; track('calculator_used', { calculator: topic?.id ?? section }); }
    if (!bad.length && changed && !shared && !save(section, values)) $('notice').textContent = 'This browser is not letting the page save your numbers.';
    onChange(bad.length ? null : values, changed);
  };
  write({ ...defaults, ...(shared ?? upgrade(load(section))) });
  // A saved value can be out of date, for example a country that is no longer listed.
  for (const field of fields) if (field.maxLength > 0) field.value = field.value.slice(0, field.maxLength);
  for (const field of fields) if (!field.checkValidity() || (field.tagName === 'SELECT' && !field.value)) write({ [field.name]: defaults[field.name] });
  // Fields can also sit elsewhere on the page and belong to the form by its id.
  for (const part of [form, ...fields.filter(field => !form.contains(field))]) part.addEventListener('input', event => update(event.target.name));
  form.addEventListener('submit', event => event.preventDefault());
  update();
  addEventListener('hashchange', () => { if (inLink()) location.reload(); });
  if (shared) {
    // Numbers from a link are only shown. They replace nothing until the reader asks for that.
    const finish = keep => {
      shared = null;
      history.replaceState(null, '', topic ? `#${topic.id}` : location.pathname);
      if (!keep) write({ ...defaults, ...upgrade(load(section)) });
      note.remove();
      update('set');
      form.dispatchEvent(new Event('rows'));
    };
    const note = el('div', { class: 'shared' }, el('p', {}, 'These numbers came from a link. Your own are not changed.'),
      el('div', { class: 'row' }, el('button', { type: 'button', onclick: () => finish(true) }, 'Save as mine'), el('button', { type: 'button', onclick: () => finish(false) }, 'Show mine')));
    form.before(note);
  }
  return { set(values) { write(values); update('set'); } };
}

/**
 * Add and remove buttons for a form with numbered rows (`name1`, `name2`, …) and a hidden `count`.
 * `bound` comes from bindForm, and `blank(i)` gives the values of an empty row.
 */
export function bindRows(form, bound, blank) {
  const rows = [...form.querySelectorAll('.item')], add = form.querySelector('[data-add]'), { count } = form.elements;
  const show = () => {
    const shown = Number(count.value);
    rows.forEach((row, i) => { row.hidden = i >= shown; row.querySelector('[data-remove]').hidden = shown === 1; });
    add.hidden = shown === rows.length;
  };
  rows.forEach((row, at) => row.querySelector('[data-remove]').addEventListener('click', () => {
    const last = Number(count.value), moved = {};
    for (let i = at + 1; i < last; i++) for (const name of Object.keys(blank(i))) moved[name] = form.elements[name.replace(/\d+$/, i + 1)].value;
    bound.set({ ...moved, ...blank(last), count: last - 1 });
    show();
    add.focus();
  }));
  add.addEventListener('click', () => {
    const next = Number(count.value) + 1;
    bound.set({ ...blank(next), count: next });
    show();
    rows[next - 1].querySelector('input').focus();
  });
  form.addEventListener('rows', show);
  show();
}

/** Draws the save, restore and erase buttons in the footer, and sets up visit counting. */
export function dataControls() {
  analytics();
  const status = el('span', { role: 'status' });
  const picker = el('input', { type: 'file', accept: 'application/json', hidden: true, onchange: async () => {
    try { restore(await picker.files[0].text()); location.reload(); }
    catch { status.textContent = 'That file is not a backup from this site. Nothing changed.'; }
    picker.value = '';
  } });
  $('data').append(
    el('p', {}, 'Your numbers stay in this browser unless you put them in a link. Clearing its data removes them, so keep a backup if they matter.'),
    el('div', { class: 'row' },
      el('button', { type: 'button', onclick: () => download('toolbox-backup.json', backup(), 'application/json') }, 'Save a backup'),
      el('button', { type: 'button', onclick: () => picker.click() }, 'Restore a backup'),
      el('button', { type: 'button', onclick: () => {
        if (confirm('Erase every number saved by these tools in this browser? This cannot be undone.')) { erase(); location.reload(); }
      } }, 'Erase everything'),
      picker, status));
}
