// Writes blood/finance/amounts.blood: where each amount of data/lithuania.json sits in the list Blood receives.
// Run it after changing public/site/amounts.js: node scripts/amounts.mjs
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { AMOUNTS } from '../public/site/amounts.js';

const name = path => path.replace(/([a-z])([A-Z])/g, '$1_$2').replaceAll('.', '_').toUpperCase();
export const build = () => ['/// Where each Lithuanian amount sits in the list JavaScript sends. Written by scripts/amounts.mjs.', 'namespace finance', '',
  ...AMOUNTS.map((path, i) => `pub const ${name(path)}: u64 = ${i}`), `pub const AMOUNT_COUNT: u64 = ${AMOUNTS.length}`, ''].join('\n');

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(new URL('../blood/finance/amounts.blood', import.meta.url), build());
