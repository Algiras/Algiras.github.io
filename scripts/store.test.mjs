import assert from 'node:assert/strict';
import test from 'node:test';

const saved = new Map();
globalThis.localStorage = { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k) };
const { backup, erase, load, restore, save } = await import('../public/site/store.js');

test('a backup brings everything back', () => {
  save('loans', { price: 150000, first: true });
  save('retire', { age: 35 });
  const file = backup();
  erase();
  assert.deepEqual(load('loans'), {});
  restore(file);
  assert.deepEqual(load('loans'), { price: 150000, first: true });
  assert.deepEqual(load('retire'), { age: 35 });
});
test('other files are refused and change nothing', () => {
  save('loans', { price: 1 });
  for (const text of ['{}', 'hello', '{"app":"toolbox","version":2}', 'null']) assert.throws(() => restore(text));
  assert.deepEqual(load('loans'), { price: 1 });
});
test('a damaged entry starts empty', () => {
  saved.set('toolbox', '{"loans":[1],"retire":{"age":{"x":1},"planTo":90},"other":{"a":1}}');
  assert.deepEqual(load('loans'), {});
  assert.deepEqual(load('retire'), { planTo: 90 });
});
