// A skillz tool: runs this site's Lithuanian tax formulas for an AI. SKILLZ_SITE is the path of public/site.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const CALCULATORS = { homes: 'homes', buy: 'buying', sell: 'selling', rent: 'renting', shares: 'shares', pay: 'pay', self: 'selfEmployed', jobless: 'jobless', childcare: 'childcare', sick: 'sick', staff: 'staffOptions', receive: 'receiving', pension: 'pensionFund', car: 'car' };

async function run({ calculator, values = {} }, site) {
  if (!site) throw new Error('Set SKILLZ_SITE to the path of public/site.');
  if (!Object.hasOwn(CALCULATORS, calculator)) throw new Error(`Unknown calculator. Choose one of: ${Object.keys(CALCULATORS).join(', ')}.`);
  const load = name => import(pathToFileURL(`${site}/${name}`).href);
  const [{ openFinance }, { openRules }] = await Promise.all([load('finance.js'), load('lithuania-rules.js')]);
  const data = JSON.parse(readFileSync(`${site}/data/lithuania.json`, 'utf8'));
  const finance = await openFinance(new Uint8Array(readFileSync(`${site}/wasm/finance.wasm`)));
  const result = openRules(data, finance.banded)[CALCULATORS[calculator]](values);
  if (JSON.stringify(result, (_, v) => (typeof v === 'number' && !Number.isFinite(v) ? 'bad' : v)).includes('"bad"')) throw new Error('A number is missing. The fields are listed in https://algiras.github.io/llms-full.txt.');
  return { year: data.year, checked: data.checked, result, link: `https://algiras.github.io/lithuania.html#${calculator}?${new URLSearchParams(values)}`, note: 'An estimate, not advice. The page links to the official rules.' };
}

createInterface({ input: process.stdin }).once('line', async line => {
  const { id, params } = JSON.parse(line);
  let answer;
  try { answer = { result: await run(params.arguments ?? {}, process.env.SKILLZ_SITE ?? params.context?.environment?.SKILLZ_SITE) }; }
  catch (error) { answer = { error: { code: -32602, message: error.message } }; }
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...answer })}\n`, () => process.exit(0));
});
