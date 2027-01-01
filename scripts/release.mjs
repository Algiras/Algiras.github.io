// GitHub Pages lets browsers keep every file for 10 minutes, so a page could load some files from before an update and some from after.
// This gives each release its own folder, site-<contents>, and points the pages to it. Recent folders stay online for pages that are already open.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KEEP = '7 days ago';
const walk = folder => readdirSync(folder, { recursive: true }).map(name => name.replaceAll('\\', '/')).filter(name => statSync(join(folder, name)).isFile()).sort();

export function nameOf(folder) {
  const hash = createHash('sha256');
  for (const name of walk(folder)) hash.update(`${name}\0`).update(createHash('sha256').update(readFileSync(join(folder, name))).digest());
  return `site-${hash.digest('hex').slice(0, 12)}`;
}

function add(folder, dist) {
  const name = nameOf(folder);
  if (!existsSync(join(dist, name))) cpSync(folder, join(dist, name), { recursive: true });
  return name;
}

export const point = (html, name) => html.replace(/\b(href|src)="((?:\.\.\/)*|\/)site\//g, `$1="$2${name}/`);

/** Commits whose files were online at some point since `since`: the newer ones, and the one they replaced. */
export function recent(repo, since = KEEP) {
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  const list = (...args) => git('log', '--first-parent', '--format=%H', ...args, '--', 'public/site');
  return [...list(`--since=${since}`), ...list(`--until=${since}`, '-1')];
}

export function release(repo, dist, since) {
  const name = add(join(dist, 'site'), dist);
  for (const page of walk(dist).filter(file => file.endsWith('.html'))) {
    const path = join(dist, page), html = readFileSync(path, 'utf8'), pointed = point(html, name);
    if (pointed !== html) writeFileSync(path, pointed);
  }
  for (const commit of recent(repo, since)) {
    const work = mkdtempSync(join(tmpdir(), 'release-'));
    try {
      execFileSync('tar', ['-xf', '-', '-C', work], { input: execFileSync('git', ['archive', commit, 'public/site'], { cwd: repo, maxBuffer: 2 ** 28 }) });
      add(join(work, 'public/site'), dist);
    } finally { rmSync(work, { recursive: true }); }
  }
  return name;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo = fileURLToPath(new URL('../', import.meta.url)), dist = join(repo, 'dist');
  // Without history the earlier folders would be lost, and pages already open would break.
  if (process.env.CI && execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: repo, encoding: 'utf8' }).trim() === 'true') throw new Error('Check out the full history (fetch-depth: 0) to build a release.');
  const name = release(repo, dist);
  console.log(`${name}, with ${readdirSync(dist).filter(file => /^site-/.test(file)).length - 1} earlier releases`);
}
