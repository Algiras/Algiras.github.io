// Refreshes the figures the tools use. Run: node scripts/data/update.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { checkCountries, checkRates } from './check.mjs';
import { fetchCountries } from './countries.mjs';
import { fetchRates } from './rates.mjs';

const folder = new URL('../../public/site/data/', import.meta.url);
const jobs = [
  ['rates.json', fetchRates, checkRates],
  ['countries.json', fetchCountries, checkCountries],
];
mkdirSync(folder, { recursive: true });
// One source failing must not stop the other from updating.
const results = await Promise.allSettled(jobs.map(async ([file, fetchData, check]) => {
  const data = await fetchData();
  const problems = check(data);
  if (problems.length) throw new Error(`${file} not updated:\n  ${problems.join('\n  ')}`);
  writeFileSync(new URL(file, folder), JSON.stringify(data, null, 1) + '\n');
  console.log(`${file} updated`);
}));
for (const result of results) {
  if (result.status === 'rejected') {
    console.error(result.reason.message);
    process.exitCode = 1;
  }
}
