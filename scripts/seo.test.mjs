import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { build, SITE } from './seo.mjs';

const at = path => new URL(`../public/${path}`, import.meta.url);
const read = path => readFileSync(at(path), 'utf8');
// Google's ownership file is not a page.
const pages = readdirSync(at('.')).filter(name => name.endsWith('.html') && !/^google[0-9a-f]+\.html$/.test(name));

test('sitemap and llms files match the pages (run node scripts/seo.mjs)', () => {
  for (const [name, content] of Object.entries(build())) assert.equal(read(name), content, name);
});

test('the sitemap lists this site\'s public pages, and only ones that exist', () => {
  const urls = [...read('sitemap.xml').matchAll(/<loc>([^<]+)/g)].map(([, url]) => url);
  for (const page of pages.filter(p => p !== '404.html')) assert.ok(urls.includes(`${SITE}/${page === 'index.html' ? '' : page}`), page);
  for (const url of urls.filter(u => u.endsWith('.html'))) assert.ok(existsSync(at(url.slice(SITE.length + 1))), url);
});

test('every page tells search engines what it is', () => {
  for (const page of pages) {
    const html = read(page);
    assert.match(html, /<title>[^<]{5,65}<\/title>/, page);
    assert.match(html, /<link rel="icon" href="\/icon\.svg"/, page);
    if (page === '404.html') { assert.match(html, /name="robots" content="noindex"/); continue; }
    assert.match(html, /<meta name="description" content="[^"]{50,170}"/, page);
    assert.ok(html.includes(`<link rel="canonical" href="${SITE}/${page === 'index.html' ? '' : page}"`), page);
    assert.match(html, /property="og:image"/, page);
    for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) assert.equal(JSON.parse(json)['@context'], 'https://schema.org', page);
  }
});

test('every old address opens a page that exists', () => {
  const moved = [...readFileSync(new URL('../src/components/Moved.tsx', import.meta.url), 'utf8').matchAll(/^ {2}'[^']+': '([^']+)'/gm)];
  assert.ok(moved.length > 10);
  for (const [, to] of moved) {
    const [page, id] = to.split('#');
    assert.ok(existsSync(at(page)), to);
    if (id) assert.ok(read(page).includes(`id="${id}"`), to);
  }
});

test('every page takes its look from the one shared stylesheet', () => {
  for (const name of [...pages, 'author/index.html', 'drops/index.html']) assert.match(read(name), /<link rel="stylesheet" href="(\.\.\/|\/)?site\/style\.css">/, name);
  for (const name of [...pages, 'author/index.html', 'drops/index.html']) assert.match(read(name), /class="bar"[\s\S]*<footer>/, name);
  assert.match(readFileSync(new URL('../src/index.css', import.meta.url), 'utf8'), /@import '\.\.\/public\/site\/style\.css'/);
});
