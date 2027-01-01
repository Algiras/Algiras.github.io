import { slide } from './motion.js';
import { openDocuments } from './pdf.js';
import { imageToPdf } from './photo.js';
import { $, download, el } from './ui.js';

const MAX_BYTES = 200 * 1024 * 1024;
const size = bytes => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const pagesText = count => `${count} ${count === 1 ? 'page' : 'pages'}`;
const files = [];
let nextId = 1;
let documents;

/** Returns what is wrong with a page list such as "1-3, 7", or an empty string. */
function pickProblem(pick, pages) {
  for (const part of pick.replace(/\s+/g, '').split(',')) {
    if (!part && !pick.trim()) return '';
    const match = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!match) return 'Write pages like 1-3, 7.';
    const from = Number(match[1]), to = Number(match[2] ?? match[1]);
    if (from < 1 || to > pages) return `This file has ${pagesText(pages)}.`;
    if (from > to) return 'Write the smaller page first.';
  }
  return '';
}

function move(index, by) {
  slide(() => {
    files.splice(index + by, 0, ...files.splice(index, 1));
    draw();
    const moved = $('files').children[index + by], [first, second] = by < 0 ? ['.up', '.down'] : ['.down', '.up'];
    (moved.querySelector(`${first}:enabled`) ?? moved.querySelector(second)).focus();
  });
}

function draw() {
  $('files').replaceChildren(...files.map((file, i) => {
    const input = el('input', { type: 'text', value: file.pick, placeholder: 'All', autocomplete: 'off', oninput: () => {
      file.pick = input.value;
      input.setCustomValidity(pickProblem(file.pick, file.pages));
      input.toggleAttribute('aria-invalid', !input.checkValidity());
    } });
    return el('li', { style: `view-transition-name: file-${file.id}` },
      el('div', {}, el('b', {}, file.name), el('div', { class: 'small soft' }, `${pagesText(file.pages)}, ${size(file.bytes.length)}`)),
      el('label', {}, 'Pages to keep', input),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'up', 'aria-label': `Move ${file.name} up`, disabled: i === 0, onclick: () => move(i, -1) }, 'Up'),
        el('button', { type: 'button', class: 'down', 'aria-label': `Move ${file.name} down`, disabled: i === files.length - 1, onclick: () => move(i, 1) }, 'Down'),
        el('button', { type: 'button', 'aria-label': `Remove ${file.name}`, onclick: () => slide(() => { files.splice(i, 1); draw(); }) }, 'Remove')));
  }));
  $('finish').hidden = files.length === 0;
}

async function add(chosen) {
  const problems = [];
  for (const file of chosen) {
    $('status').textContent = `Opening ${file.name}.`;
    try {
      const total = files.reduce((sum, f) => sum + f.bytes.length, file.size);
      if (total > MAX_BYTES) { problems.push(`${file.name} would take you over 200 MB.`); continue; }
      const bytes = file.type.startsWith('image/') ? await imageToPdf(file) : new Uint8Array(await file.arrayBuffer());
      const pages = documents.pages(bytes);
      if (pages < 1) problems.push(`${file.name} could not be opened. It may be locked, damaged or not a PDF.`);
      else files.push({ id: nextId++, name: file.name, bytes, pages, pick: '' });
    } catch (error) {
      console.error(error);
      problems.push(`${file.name} could not be opened.`);
    }
  }
  $('status').textContent = problems.join(' ');
  slide(draw);
}

function make() {
  const wrong = [...$('files').querySelectorAll('input')].find(input => !input.checkValidity());
  if (wrong) { $('status').textContent = wrong.validationMessage; wrong.focus(); return; }
  let made = null;
  try { made = documents.join(files); } catch (error) { console.error(error); }
  if (!made) { $('status').textContent = 'These files could not be joined. Remove them one at a time to find the one that fails.'; return; }
  download('documents.pdf', made, 'application/pdf');
  $('status').textContent = `Saved documents.pdf: ${pagesText(documents.pages(made))}, ${size(made.length)}.`;
}

try {
  documents = await openDocuments();
  $('picker').addEventListener('change', async () => { await add([...$('picker').files]); $('picker').value = ''; });
  $('make').addEventListener('click', make);
  $('clear').addEventListener('click', () => { files.length = 0; $('status').textContent = ''; draw(); });
  for (const name of ['dragover', 'dragleave', 'drop']) {
    $('drop').addEventListener(name, event => {
      event.preventDefault();
      $('drop').classList.toggle('over', name === 'dragover');
      if (name === 'drop') add([...event.dataTransfer.files]);
    });
  }
} catch (error) {
  console.error(error);
  $('status').textContent = 'The document tools could not start. Reload the page, or try a newer browser.';
}
