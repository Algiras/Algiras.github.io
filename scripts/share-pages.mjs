// Writes public/share: a page per Lithuanian calculator, and the picture social networks show for every calculator.
// Run it after changing rules or titles: node scripts/share-pages.mjs [path to Chrome]
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { openFinance } from '../public/site/finance.js';
import { openRules } from '../public/site/lithuania-rules.js';

const SITE = 'https://algiras.github.io';
const chrome = process.argv[2] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const root = new URL('../public/', import.meta.url), out = new URL('share/', root);
const read = path => readFileSync(new URL(path, root));
const data = JSON.parse(read('site/data/lithuania.json'));
const finance = await openFinance(new Uint8Array(read('site/wasm/finance.wasm')));
const rules = openRules(data, finance.banded);
const range = (count, step) => Array.from({ length: count + 1 }, (_, i) => i * step);

const fund = rules.pensionFund({ value: 15000, own: 7000, state: 4000, oldAge: false, gross: 2500, years: 20, annualReturn: 5 });
const loan = extra => { const { balances } = finance.loan({ principal: 127500, months: 300, rates: new Array(300).fill(3.5), extra }); return range(25, 12).map(m => balances[m] ?? 0); };
const home = finance.rentOrBuy({ price: 150000, down: 22500, rate: 3.5, loanYears: 25, buyingCost: 1.5, sellingCost: 3, upkeep: 1, rent: 650, rentGrowth: 3, growth: 3, investReturn: 5, years: 20 });
const debts = order => finance.debts([{ owed: 4000, rate: 20, minimum: 120 }, { owed: 2500, rate: 11, minimum: 70 }, { owed: 8000, rate: 6, minimum: 180 }], 100, order).totals;
const grow = rate => range(25, 1).map(y => 5000 * (1 + rate) ** y + 2400 * ((1 + rate) ** y - 1) / rate);

const topics = {
  homes: { title: 'Home tax in Lithuania', text: 'What you owe a year for your homes, and why it matters where you are registered.', lines: [1, 2].map(owners => range(40, 20000).map(others => rules.homes({ main: 0, others, owners, mainRate: 0.1 }).total)) },
  buy: { title: 'Costs of buying a home in Lithuania', text: 'Notary and register fees, and the cash to have ready.', lines: [0, 1].map(loaned => range(40, 15000).map(price => rules.buying({ price, loan: loaned, objects: 1 }).total)) },
  sell: { title: 'Tax when you sell property in Lithuania', text: 'When a sale is free of tax, and what you pay when it is not.', lines: [range(40, 7500).map(gain => rules.selling({ gain }).tax)] },
  rent: { title: 'Tax on rent in Lithuania', text: 'Income tax or a business licence: see which costs less.', lines: ['plain', 'licensed'].map(way => range(40, 50).map(rent => rules.renting({ rent, homes: 1, licence: 400 })[way])) },
  shares: { title: 'Tax on shares in Lithuania', text: 'An ordinary account or an investment account: see the tax on both.', lines: ['plain', 'account'].map(way => range(40, 5000).map(gain => rules.shares({ gain, held: 'short' })[way])) },
  staff: { title: 'Employer stock options in Lithuania', text: 'What you keep if you wait three years, and if you do not.', lines: ['late', 'early'].map(way => range(40, 1).map(sells => Math.max(0, rules.staffOptions({ shares: 1000, pays: 1, worth: Math.max(1, sells), sells: Math.max(1, sells), gross: 3000 })[way].keep))) },
  sick: { title: 'Sick pay in Lithuania', text: 'What you get for the days you miss, and who pays it.', lines: [range(21, 1).map(days => rules.sick({ pay: 2000, days, employerRate: 62.06 }).usual), range(21, 1).map(days => { const s = rules.sick({ pay: 2000, days, employerRate: 62.06 }); return s.employerNet + s.sodraNet; })] },
  receive: { title: 'Tax on inheritance and gifts in Lithuania', text: 'Who pays nothing, and what the others pay.', lines: ['gift', 'inherited'].map(way => range(60, 5000).map(value => rules.receiving({ value })[way])) },
  jobless: { title: 'Unemployment benefit in Lithuania', text: 'What you would get each month for nine months.', lines: [range(9, 1).map(month => rules.jobless({ pay: 2000 })[Math.min(2, Math.floor(month / 3))])] },
  childcare: { title: 'Childcare leave: 18 or 24 months?', text: 'What each choice pays after tax in Lithuania, month by month.', lines: [24, 18].map(until => { let sum = 0; return range(22, 1).map(i => (sum += rules.childcare({ pay: 2000, otherPay: 2500, until, both: true }).months[i]?.net ?? 0)); }) },
  pay: { title: 'Pay after tax in Lithuania', text: 'What reaches your account, what goes to tax, and the new relief for parents.', lines: [range(40, 150), range(40, 150).map(gross => rules.pay({ gross }).net)] },
  pension: { title: 'Stay in the pension fund, or leave?', text: 'Anyone can leave the second pillar until the end of 2027. See both ways side by side.', lines: [fund.stay, fund.alone] },
  self: { title: 'Self-employed in Lithuania: what you keep', text: 'Income tax, Sodra and health cover on individual activity.', lines: [range(40, 2500), range(40, 2500).map(income => rules.selfEmployed({ income }).kept)] },
  oldage: { title: 'Your state pension in Lithuania', text: 'What Sodra would pay you, and what changes if you take it early or late.', lines: [40, 20].map(more => range(20, 1).map(i => rules.oldAge({ years: 15, units: 15, more: more * i / 20, gross: 2500, shift: 0 }).amount)) },
  baby: { title: 'Maternity and paternity pay in Lithuania', text: 'What both parents get after tax when a baby is born.', lines: [range(40, 100).map(pay => rules.baby({ mother: pay, father: 0, paternityDays: 0, children: 1 }).maternity.net), range(40, 100).map(pay => rules.baby({ mother: 0, father: pay, paternityDays: 30, children: 1 }).paternity.net)] },
  leaving: { title: 'Severance pay in Lithuania', text: 'What you are paid when a job ends: severance, unused holiday and long service.', lines: ['57', '56'].map(reason => range(40, 0.625).map(years => rules.leaving({ pay: 2000, years, reason, agreed: 0, unused: 10 }).total)) },
  car: { title: 'Car registration tax in Lithuania', text: 'The one-time tax by CO₂ and fuel.', lines: ['diesel', 'petrol'].map(fuel => range(40, 8).map(co2 => rules.car({ co2, fuel }))) },
};
const pages = {
  home: { title: 'Money tools, code and books by Algimantas Krasauskas', lines: [grow(0.06), grow(0.045)] },
  lithuania: { title: 'Taxes and fees in Lithuania', lines: topics.homes.lines },
  loans: { title: 'Plan a home loan', lines: [loan(0), loan(150)] },
  'rent-or-buy': { title: 'Rent or buy?', lines: [home.map(r => r.buy), home.map(r => r.rent)] },
  invest: { title: 'What could it grow to?', lines: [grow(0.06), grow(0.045)] },
  options: { title: 'What could an option make or lose?', lines: [0.5, 0.001].map(years => range(40, 1.5).map(x => finance.option({ spot: 70 + x, strike: 100, years, swing: 30, rate: 2, put: false }).price)) },
  tracker: { title: 'Track your investments', lines: [grow(0.07), grow(0.001)] },
  return: { title: 'What did it really earn?', lines: [grow(0.09), grow(0.04)] },
  retire: { title: 'Will the money last?', lines: [grow(0.05), grow(0.02)] },
  debts: { title: 'Which debt first?', lines: [debts('minimums'), debts('rate')] },
};

const page = (id, { title, text }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; form-action 'none'; base-uri 'none'; object-src 'none'">
  <title>${title}</title>
  <meta name="description" content="${text}">
  <meta name="robots" content="noindex">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${text}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${SITE}/share/${id}.html">
  <meta property="og:image" content="${SITE}/share/${id}.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="stylesheet" href="../site/style.css">
</head>
<body>
  <main><h1>${title}</h1><p><a href="../lithuania.html#${id}">Open the calculator</a></p></main>
  <script type="module" src="../site/open-shared.js"></script>
</body>
</html>
`;

function picture({ title, lines }) {
  const top = Math.max(...lines.flat()), low = Math.min(0, ...lines.flat()), y = v => 250 - (v - low) / (top - low) * 240;
  const paths = lines.map((values, i) => {
    const line = values.map((v, x) => `${(x / (values.length - 1) * 1200).toFixed(1)},${y(v).toFixed(1)}`).join(' L');
    return `<path d="M${line} L1200,260 L0,260Z" fill="${['#257de0', '#00b894'][i]}" opacity="0.16"/><path d="M${line}" fill="none" stroke="${['#5ea6f5', '#2fd3b0'][i]}" stroke-width="6"/>`;
  }).join('');
  return `<!doctype html><meta charset="utf-8"><style>
    body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: linear-gradient(120deg, #1e1f20, #16323a); color: #fff; font-family: system-ui, sans-serif; position: relative; }
    h1 { margin: 0; padding: 64px 72px 0; font-size: 76px; line-height: 1.06; letter-spacing: -0.035em; max-width: 1000px; text-wrap: balance; }
    p { position: absolute; left: 72px; bottom: 30px; margin: 0; font-size: 28px; color: #e3edf0; }
    svg { position: absolute; left: 0; bottom: 84px; }
  </style><h1>${title}</h1><svg width="1200" height="260">${paths}</svg><p>Free calculator at algiras.github.io</p>`;
}

mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'share-'));
const draw = async ([id, topic]) => {
  if (id in topics) writeFileSync(new URL(`${id}.html`, out), page(id, topic));
  const source = join(work, `${id}.html`);
  writeFileSync(source, picture(topic));
  await promisify(execFile)(chrome, ['--headless', '--disable-gpu', '--hide-scrollbars', '--window-size=1200,630', `--user-data-dir=${join(work, `profile-${id}`)}`, `--screenshot=${new URL(`${id}.png`, out).pathname.replaceAll('%20', ' ')}`, pathToFileURL(source).href], { timeout: 60000 });
};
const waiting = Object.entries({ ...topics, ...pages });
await Promise.all(Array.from({ length: 4 }, async () => { while (waiting.length) await draw(waiting.shift()); }));
rmSync(work, { recursive: true });
