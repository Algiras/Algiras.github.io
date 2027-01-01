import { openDocuments } from './pdf.js';
import { BLANKS_KEY, load, save } from './store.js';
import { $, download, el, svg } from './ui.js';

const CAPTIONS = { lt: 'Vardas, pavardė, parašas, data', en: 'Name, signature, date' };
const BLANK = '____________________';
const form = $('form'), fields = form.elements;
const samples = {};

const readFilled = () => { try { return JSON.parse(sessionStorage.getItem(BLANKS_KEY)) ?? {}; } catch { return {}; } };
// What goes in the blanks can be private, so it lasts only as long as the tab.
const filled = readFilled();
const names = text => [...new Set([...text.matchAll(/\{\{([^{}\n]+)\}\}/g)].map(match => match[1].trim()))];
const escape = value => value.replace(/[\\`*_[\]|<>#{}]/g, '\\$&').replace(/\s+/g, ' ');
const complete = text => text.replace(/\{\{([^{}\n]+)\}\}/g, (_, name) => escape(filled[name.trim()]?.trim() || BLANK));

async function sample() {
  const { value: name } = fields.sample, { value: language } = fields.language;
  if (name === 'blank') return '';
  const response = await fetch(new URL(`contracts/${name}-${language}.md`, import.meta.url));
  if (!response.ok) throw new Error(`Sample: HTTP ${response.status}`);
  return (samples[`${name}-${language}`] ??= await response.text());
}

function showBlanks() {
  const wanted = names(fields.text.value);
  $('blanks').hidden = wanted.length === 0;
  if ([...$('fields').querySelectorAll('input')].map(input => input.dataset.name).join('\n') === wanted.join('\n')) return;
  $('fields').replaceChildren(...wanted.map(name => {
    const input = el('input', { type: 'text', maxlength: 500, autocomplete: 'off', 'data-name': name });
    input.value = filled[name] ?? '';
    return el('label', {}, name, input);
  }));
}

const page = (pieces, at, count) => svg('svg', { viewBox: '0 0 595 842', role: 'img', 'aria-label': `Page ${at + 1} of ${count}: ${pieces.map(p => p.text).join(' ')}` },
  ...pieces.map(p => (p.wide > 0 ? svg('line', { x1: p.x, x2: p.x + p.wide, y1: 842 - p.y, y2: 842 - p.y })
    : svg('text', { x: p.x, y: 842 - p.y, 'font-size': p.size, ...(p.face === 1 ? { 'font-weight': 700 } : p.face === 2 ? { 'font-style': 'italic' } : {}) }, p.text))));

try {
  const fontBytes = name => fetch(new URL(`fonts/${name}.ttf`, import.meta.url)).then(async r => { if (!r.ok) throw new Error(`Font: HTTP ${r.status}`); return new Uint8Array(await r.arrayBuffer()); });
  const [documents, ...fonts] = await Promise.all([openDocuments(), ...['regular', 'bold', 'italic'].map(fontBytes)]);
  const contract = () => ({ text: complete(fields.text.value), caption: CAPTIONS[fields.language.value], size: Number(fields.size.value), numbered: fields.numbered.checked });

  const draw = () => {
    const made = documents.contract(contract(), fonts, true);
    if (!made) { $('status').textContent = 'This text is too long to lay out.'; return; }
    $('pages').replaceChildren(...made.pages.map((pieces, at) => page(pieces, at, made.pages.length)));
    $('status').textContent = made.missing ? `These characters cannot be printed: ${[...made.missing].join(' ')}` : '';
  };
  const keep = () => {
    const values = { language: fields.language.value, sample: fields.sample.value, text: fields.text.value, size: fields.size.value, numbered: fields.numbered.checked };
    if (!save('contract', values)) $('status').textContent = 'This browser is not letting the page save your text, so save the Markdown before you leave.';
  };
  const setText = text => { fields.text.value = text; showBlanks(); draw(); keep(); };

  const saved = load('contract');
  for (const name of ['language', 'sample', 'size']) if ([...fields[name].options].some(option => option.value === saved[name])) fields[name].value = saved[name];
  if (!saved.size) fields.size.value = '11';
  fields.numbered.checked = saved.numbered !== false;
  let chosen = [fields.language.value, fields.sample.value], original = await sample();
  setText(typeof saved.text === 'string' ? saved.text : original);

  let timer;
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', async ({ target }) => {
    if (target === fields.language || target === fields.sample) {
      const edited = fields.text.value.trim() && fields.text.value !== original;
      if (edited && !confirm('Replace your text with this sample?')) { [fields.language.value, fields.sample.value] = chosen; return; }
      try {
        original = await sample();
        chosen = [fields.language.value, fields.sample.value];
        setText(original);
      } catch (error) {
        console.error(error);
        [fields.language.value, fields.sample.value] = chosen;
        $('status').textContent = 'The sample could not be loaded. Check your connection and try again.';
      }
      return;
    }
    if (target.dataset.name) {
      filled[target.dataset.name] = target.value;
      try { sessionStorage.setItem(BLANKS_KEY, JSON.stringify(filled)); } catch { /* They still last until the page closes. */ }
    }
    clearTimeout(timer);
    timer = setTimeout(() => { showBlanks(); draw(); keep(); }, 150);
  });
  $('picker').addEventListener('change', async () => {
    const [file] = $('picker').files;
    $('picker').value = '';
    if (!file) return;
    if (file.size > 200000) { $('status').textContent = 'That file is too long. Choose one under 200 KB.'; return; }
    const edited = fields.text.value.trim() && fields.text.value !== original;
    if (!edited || confirm('Replace your text with this file?')) setText(await file.text());
  });

  const title = () => (fields.text.value.match(/^#\s+(.+)$/m)?.[1] ?? 'contract').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'contract';
  $('make').addEventListener('click', () => {
    const made = documents.contract(contract(), fonts);
    if (!made) { $('status').textContent = 'The PDF could not be made. Try a shorter text.'; return; }
    download(`${title()}.pdf`, made, 'application/pdf');
    const empty = names(fields.text.value).filter(name => !filled[name]?.trim()).length;
    $('status').textContent = `Saved ${title()}.pdf.${empty ? ` ${empty} ${empty === 1 ? 'blank is' : 'blanks are'} left to fill in by hand.` : ''}`;
  });
  $('keep').addEventListener('click', () => download(`${title()}.md`, fields.text.value, 'text/markdown'));
} catch (error) {
  console.error(error);
  $('status').textContent = 'The contract tool could not start. Reload the page, or try a newer browser.';
}
