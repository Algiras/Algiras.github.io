import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { nameOf, point, release } from './release.mjs';

const root = new URL('../public/', import.meta.url);

test('each release has its own folder, and recent ones stay', () => {
  const repo = mkdtempSync(join(tmpdir(), 'release-test-')), site = join(repo, 'public/site'), dist = join(repo, 'dist');
  const git = (args, date) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, stdio: 'pipe', env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } });
  const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString();
  try {
    mkdirSync(join(site, 'data'), { recursive: true });
    git(['init', '-q'], daysAgo(0));
    writeFileSync(join(repo, 'public/index.html'), '<script src="site/a.js"></script>');
    const names = {};
    for (const [text, age] of [['oldest', 30], ['replaced', 20], ['recent', 2], ['now', 0]]) {
      writeFileSync(join(site, 'a.js'), text);
      writeFileSync(join(site, 'data/b.json'), '{}');
      git(['add', '-A'], daysAgo(age));
      git(['commit', '-q', '-m', text], daysAgo(age));
      names[text] = nameOf(site);
    }
    cpSync(join(repo, 'public'), dist, { recursive: true });
    assert.equal(release(repo, dist), names.now);
    assert.equal(readFileSync(join(dist, 'index.html'), 'utf8'), `<script src="${names.now}/a.js"></script>`);
    // "replaced" was still online until two days ago. "oldest" was not.
    for (const text of ['replaced', 'recent', 'now']) assert.equal(readFileSync(join(dist, names[text], 'a.js'), 'utf8'), text);
    assert.ok(!existsSync(join(dist, names.oldest)));
    assert.ok(existsSync(join(dist, 'site/data/b.json')));
  } finally { rmSync(repo, { recursive: true }); }
});

test('no page loads a file from the shared folder', () => {
  const pages = readdirSync(root, { recursive: true }).filter(file => file.endsWith('.html'));
  assert.ok(pages.length > 30);
  for (const page of pages) assert.doesNotMatch(point(readFileSync(new URL(page, root), 'utf8'), 'site-1'), /(href|src)=["']?[./]*site\//, page);
  assert.equal(point('<a href="https://algiras.github.io/site/data/rates.json">', 'site-1'), '<a href="https://algiras.github.io/site/data/rates.json">');
});
