import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const path = name => fileURLToPath(new URL(`../${name}`, import.meta.url));
const ask = (calculator, values) => JSON.parse(execFileSync(process.execPath, [path('agents/lithuania.mjs')], {
  input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, params: { arguments: { calculator, values } } })}\n`, env: { ...process.env, SKILLZ_SITE: path('public/site') },
}));

test('the skillz tool gives the same answers as the site', () => {
  assert.deepEqual(ask('jobless', { pay: 1500 }).result.result.steps, [861.75, 711.75, 561.75]);
  assert.match(ask('rent', { rent: 600, homes: 1, licence: 400, other: 0 }).result.link, /lithuania\.html#rent\?rent=600&homes=1/);
  assert.match(ask('rent', { homes: 1 }).error.message, /number is missing/);
  assert.match(ask('jobless', {}).error.message, /number is missing/);
  assert.equal(ask('leaving', { pay: 1400, years: 6, reason: '57', agreed: 0, unused: 0 }).result.result.wages, 2);
  assert.match(ask('constructor', {}).error.message, /Unknown calculator/);
});
