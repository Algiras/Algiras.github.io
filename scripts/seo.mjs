// Writes what search engines and AI agents read: sitemap.xml, llms.txt and llms-full.txt, all taken from the pages.
// Run it after changing a page: node scripts/seo.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const SITE = 'https://algiras.github.io';
export const CALCULATORS = ['lithuania', 'loans', 'rent-or-buy', 'invest', 'options', 'tracker', 'return', 'retire', 'debts'];
// Live pages the home page does not link to directly.
const MORE = ['author/', 'drops/', 'memory-palace/', 'privacy.html'];
const at = path => new URL(`../public/${path}`, import.meta.url);
const read = path => readFileSync(at(path), 'utf8');
const text = html => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const first = (html, pattern) => html.match(pattern)?.[1] ?? '';
const attribute = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];

/** What can go in a link to this calculator. */
function fields(html) {
  return [...html.matchAll(/<label[^>]*>([\s\S]*?)<\/label>/g)].map(([, label]) => {
    const tag = first(label, /(<(?:input|select)[^>]*>)/), name = attribute(tag, 'name');
    if (!name) return null;
    const title = text(label.replace(/<select[\s\S]*<\/select>/, ''));
    const options = [...label.matchAll(/<option value="([^"]*)">([^<]*)/g)].map(([, value, words]) => `\`${value}\` (${words})`);
    const kind = attribute(tag, 'type') === 'checkbox' ? '`true` or `false`'
      : attribute(tag, 'type') === 'number' ? `a number from ${attribute(tag, 'min')} to ${attribute(tag, 'max')}`
      : options.length ? options.join(', ')
      : name === 'country' ? 'a two-letter country code, such as `LT`'
      : name === 'term' ? '`3m`, `6m` or `12m`' : 'text';
    return `- \`${name}\`: ${title}. Takes ${kind}.`;
  }).filter(Boolean);
}

const sources = html => [...html.matchAll(/<ul class="sources">([\s\S]*?)<\/ul>/g)].flatMap(([, list]) => [...list.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, url, words]) => `- [${text(words)}](${url.replace(/&amp;/g, '&').replace(/[()]/g, c => (c === '(' ? '%28' : '%29'))})`));
const notes = html => [...html.matchAll(/<p class="small soft"[^>]*>([\s\S]*?)<\/p>/g)].map(([, words]) => `- ${text(words)}`);
const about = page => ({ title: text(first(page, /<title>([^<]*)/)), description: first(page, /<meta name="description" content="([^"]*)"/) });

function section(title, url, intro, html, level) {
  const h = '#'.repeat(level), part = (name, lines) => (lines.length ? [`${h}# ${name}`, '', ...lines, ''] : []);
  return [`${h} ${title}`, '', url, '', ...(intro ? [intro, ''] : []), ...part('Fields', fields(html)), ...part('Good to know', notes(html)), ...part('Sources', sources(html))];
}

const topics = page => [...page.matchAll(/<section class="topic" id="([^"]+)"[\s\S]*?\n {4}<\/section>/g)].map(([html, id]) => ({ id, html, title: text(first(html, /<h2[^>]*>([\s\S]*?)<\/h2>/)), intro: text(first(html, /<p class="soft">([\s\S]*?)<\/p>/)) }));

/** The site's own pages and projects, in the order the home page links to them. */
const linked = () => [...new Set([...read('index.html').matchAll(/<a [^>]*href="(https:\/\/algiras\.github\.io\/[^"#]+|[a-z][a-z-]*\.html|[a-z]+\/)"/g)].map(([, url]) => new URL(url, `${SITE}/`).href))];

export function build() {
  const urls = [`${SITE}/`, ...linked().filter(url => !url.endsWith('/classic.html')), ...MORE.map(path => `${SITE}/${path}`)];
  const sitemap = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...[...new Set(urls)].map(url => `  <url><loc>${url}</loc></url>`), '</urlset>', ''].join('\n');

  const entry = name => { const { title, description } = about(read(`${name}.html`)); return `- [${title}](${SITE}/${name}.html): ${description}`; };
  const projects = [...read('index.html').matchAll(/<li><b[^>]*>([^<]+)<\/b><p>([\s\S]*?)<\/p><span class="links"><a href="([^"]+)"/g)].map(([, name, words, url]) => `- [${name}](${new URL(url, `${SITE}/`).href}): ${text(words)}`);
  const intro = ['# Algimantas Krasauskas', '', `> ${about(read('index.html')).description}`, ''];
  const how = [
    'The calculators run in the browser with WebAssembly, need no account, and send no numbers anywhere. They give estimates, not financial, tax or legal advice.', '',
    'To give someone a calculator that is already filled in, put the fields after the `#`:', '',
    `- \`${SITE}/loans.html#price=150000&down=30000&years=25\``,
    `- \`${SITE}/lithuania.html#rent?rent=600&homes=1&licence=400\` (this page has several calculators, so the name comes first)`, '',
    'Fields you leave out keep their starting value. The page says that the numbers came from a link, and does not replace the ones a visitor saved.', '',
  ];
  const lithuania = topics(read('lithuania.html'));
  const llms = [...intro, ...how, '## Calculators', '', ...CALCULATORS.map(entry), '', '## Calculators for Lithuania', '', ...lithuania.map(t => `- [${t.title}](${SITE}/lithuania.html#${t.id}): ${t.intro}`), '',
    '## Documents', '', entry('contract'), entry('documents'), '', '## Data', '',
    `- [Lithuanian rates and limits](${SITE}/site/data/lithuania.json): JSON, with the year and the day it was checked`,
    `- [Euribor and home loan rates](${SITE}/site/data/rates.json): JSON, from the European Central Bank`,
    `- [Prices, pensions and life expectancy by country](${SITE}/site/data/countries.json): JSON, from Eurostat`, '',
    '## Projects and books', '', ...projects, '',
    '## Optional', '', `- [Every calculator in full](${SITE}/llms-full.txt): all fields, assumptions and official sources`, `- [Privacy and terms](${SITE}/privacy.html)`, '- [Source code](https://github.com/Algiras/Algiras.github.io)', ''].join('\n');

  const full = [...intro, ...how, ...CALCULATORS.flatMap(name => {
    const page = read(`${name}.html`), { title, description } = about(page), url = `${SITE}/${name}.html`;
    if (name !== 'lithuania') return section(title, url, description, page, 2);
    return [`## ${title}`, '', url, '', description, '', ...lithuania.flatMap(t => section(t.title, `${url}#${t.id}`, t.intro, t.html, 3))];
  })].join('\n');
  return { 'sitemap.xml': sitemap, 'llms.txt': llms, 'llms-full.txt': `${full.trim()}\n` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const [name, content] of Object.entries(build())) writeFileSync(at(name), content);
