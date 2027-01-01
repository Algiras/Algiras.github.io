import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { openDocuments } from '../public/site/pdf.js';

const read = path => new Uint8Array(readFileSync(new URL(`../public/site/${path}`, import.meta.url)));
const documents = await openDocuments(read('wasm/documents.wasm'));
const fonts = ['regular', 'bold', 'italic'].map(name => read(`fonts/${name}.ttf`));
const options = { caption: 'Parašas', size: 11, numbered: false };
const view = (text, more = {}) => documents.contract({ text, ...options, ...more }, fonts, true);
const lines = made => made.pages.map(pieces => [...new Set(pieces.filter(p => p.text).map(p => p.y))].map(y => pieces.filter(p => p.text && p.y === y).map(p => p.text).join('')));
const printed = made => lines(made).flat().join(' ').replace(/\s+/g, '');

test('bold, italic, escapes and blanks', () => {
  const [pieces] = view('A **bold** and *slanted* and ***both***, snake_case_word, 2 * 3, \\*plain\\*, ____').pages;
  assert.deepEqual(pieces.map(p => [p.face, p.text]), [[0, 'A '], [1, 'bold'], [0, ' and '], [2, 'slanted'], [0, ' and '], [1, 'both'], [0, ', snake_case_word, 2 * 3, *plain*, ____']]);
});

test('clause numbers stay as written, and a number in a sentence is not a list', () => {
  const [pieces] = view('1. One\n2. Two\n\n1.1. Clause\n\n2.10 Other\n\nInterest is\n5.5 percent').pages;
  assert.deepEqual(pieces.map(p => p.text), ['1.', 'One', '2.', 'Two', '1.1.', 'Clause', '2.10', 'Other', 'Interest is 5.5 percent']);
});

test('no word is lost in long text, tables and signatures, and nothing leaves the page', () => {
  const word = i => `žodis${i}`, many = n => Array.from({ length: n }, (_, i) => word(i)).join(' ');
  for (const text of [many(3000), `# ${many(40)}`, `| A | B |\n|---|---|\n| ${many(1500)} | b |\n| after | c |`, `[signatures: ${many(30)} | B | C]`, `- ${many(900)}`, 'x'.repeat(900)]) {
    const made = view(text), all = printed(made);
    const wanted = text.replace(/^# |^- |\|---\|---\||^\[signatures: |\]$|[|\s]/g, '');
    assert.equal([...all.replaceAll('Parašas', '').replaceAll('•', '')].sort().join(''), [...wanted.replace(/^# |^- /, '')].sort().join(''));
    for (const p of made.pages.flat()) assert.ok(p.x >= 70 && p.x < 530 && p.y >= 70 && p.y <= 775, JSON.stringify(p));
  }
});

test('a heading stays with the text under it', () => {
  for (let n = 30; n < 50; n++) {
    const pages = lines(view(`${'line  \n'.repeat(n)}\n\n## Heading\n\nText under it`));
    assert.equal(pages.findIndex(p => p.includes('Heading')), pages.findIndex(p => p.includes('Text under it')));
  }
});

test('signatures never stand alone on a page', () => {
  for (const before of ['Last clause', '## Ending\n\n1.1. Last clause', '| Last clause | b |', '[center: Last clause]']) for (let n = 25; n < 50; n++) {
    const made = view(`${'line  \n'.repeat(n)}\n\n${before}\n\n[signatures: Seller | Buyer]`), pages = lines(made);
    const at = pages.findIndex(p => p.some(line => line.includes('Seller')));
    assert.ok(pages[at].some(line => line.includes('Last clause')), `${before} ${n}`);
    if (before.startsWith('##')) assert.ok(pages[at].includes('Ending'), `${n}`);
    assert.equal(pages.flat().filter(line => line === 'line').length, n);
    for (const p of made.pages.flat()) assert.ok(p.y >= 70 && p.y <= 775);
  }
});

test('characters the fonts lack are reported, and Lithuanian is not among them', () => {
  assert.equal(view('ąčęėįšųūž ĄČĘĖĮŠŲŪŽ „“ – € №').missing, '');
  assert.equal(view('中 and 😀 and 中').missing, '中😀');
});

test('the PDF opens, and its text can be searched', () => {
  const made = documents.contract({ text: '# Sutartis ąž\n\nTekstas\n\n[new page]\n\nAntras', ...options, numbered: true }, fonts);
  assert.equal(documents.pages(made), 2);
  const file = Buffer.from(made).toString('latin1');
  assert.ok(file.includes('/Title <FEFF0053007500740061007200740069007300200105017E>'));
  const streams = [...file.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(m => inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'));
  const map = new Map([...streams.find(s => s.includes('beginbfchar')).matchAll(/<(\w{4})> <(\w{4})>/g)].map(m => [m[1], String.fromCharCode(parseInt(m[2], 16))]));
  const text = streams.at(-1).match(/<(\w+)> Tj/)[1].match(/.{4}/g).map(glyph => map.get(glyph)).join('');
  assert.equal(text, 'Antras');
});

test('input that does not work is refused', () => {
  assert.equal(documents.contract({ text: 'a', ...options, size: 40 }, fonts), null);
  assert.equal(documents.contract({ text: 'a', ...options }, [fonts[0], fonts[1], new Uint8Array(50)]), null);
  assert.equal(view('').pages.length, 1);
});

test('every sample fits in two pages, and both languages have the same clauses', () => {
  const sample = name => new TextDecoder().decode(read(`contracts/${name}`));
  const names = readdirSync(new URL('../public/site/contracts/', import.meta.url));
  assert.equal(names.length, 6);
  for (const name of names) {
    const made = view(sample(name).replace(/\{\{[^}]+\}\}/g, 'Vardenis Pavardenis'));
    assert.ok(made.pages.length <= 2, name);
    assert.equal(made.missing, '');
    assert.ok(!/[{}[\]]|\*\*/.test(printed(made)), name);
  }
  const clauses = name => sample(name).match(/^\d+\.\d+\./gm).join();
  for (const name of ['loan', 'rent', 'services']) assert.equal(clauses(`${name}-lt.md`), clauses(`${name}-en.md`));
});
