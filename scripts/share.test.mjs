import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { sharedValues, shareLink } from '../public/site/share.js';

const root = new URL('../public/', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

test('numbers survive a link, and stay after the #', () => {
  const values = { price: 150000.5, name1: 'Kortelė & co?', saving: true, oldAge: false };
  const link = new URL(shareLink('https://example.com/loans.html', values));
  assert.equal(link.search, '');
  assert.deepEqual(sharedValues(link.hash), { price: '150000.5', name1: 'Kortelė & co?', saving: true, oldAge: 'false' });
  assert.equal(shareLink('https://example.com/loans.html', null), 'https://example.com/loans.html');
});

test('a link belongs to one calculator', () => {
  assert.deepEqual(sharedValues('#homes?main=1', 'homes'), { main: '1' });
  assert.equal(sharedValues('#homes?main=1', 'pay'), null);
  assert.equal(sharedValues('#homes', 'homes'), null);
});

test('every calculator has its page and picture', () => {
  for (const [, id] of read('lithuania.html').matchAll(/class="topic" id="(\w+)"/g)) assert.match(read(`share/${id}.html`), new RegExp(`lithuania\\.html#${id}"`));
  const pages = ['index.html', ...readdirSync(new URL('share/', root)).filter(f => f.endsWith('.html')).map(f => `share/${f}`), 'loans.html', 'rent-or-buy.html', 'invest.html', 'options.html', 'tracker.html', 'return.html', 'retire.html', 'debts.html', 'lithuania.html'];
  for (const page of pages) {
    const [, image] = read(page).match(/og:image" content="https:\/\/algiras\.github\.io\/([^"]+)"/);
    assert.ok(existsSync(new URL(image, root)), image);
  }
});
