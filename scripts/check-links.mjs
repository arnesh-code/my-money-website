/* Static QA for the built site: verifies every relative link + asset
   referenced from dist/*.html actually exists on disk. */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

const root = resolve(process.argv[2] || 'dist');
const htmlFiles = readdirSync(root).filter((f) => f.endsWith('.html'));

const ATTR_RE = /(?:href|src)\s*=\s*"([^"]+)"/g;
const problems = [];
let checked = 0;

for (const file of htmlFiles) {
  const full = join(root, file);
  const html = readFileSync(full, 'utf8');
  let m;
  while ((m = ATTR_RE.exec(html))) {
    const raw = m[1];
    if (/^(https?:|mailto:|data:|#|tel:)/i.test(raw)) continue;
    const [pathOnly] = raw.split('#');
    if (!pathOnly) continue;
    const target = resolve(dirname(full), pathOnly);
    checked++;
    if (!existsSync(target)) {
      problems.push(`${file} -> ${raw} (MISSING)`);
      continue;
    }
    // Anchor targets
    const hash = raw.split('#')[1];
    if (hash && pathOnly.endsWith('.html')) {
      const targetHtml = readFileSync(target, 'utf8');
      if (!new RegExp(`id="${hash}"`).test(targetHtml)) {
        problems.push(`${file} -> ${raw} (missing anchor #${hash})`);
      }
    } else if (hash && !pathOnly) {
      if (!new RegExp(`id="${hash}"`).test(html)) {
        problems.push(`${file} -> ${raw} (missing anchor #${hash})`);
      }
    }
  }
}

/* Also verify the source pages reference files that exist pre-build */
const srcRoot = resolve('.');
const srcProblems = [];
for (const file of htmlFiles) {
  const src = join(srcRoot, file);
  if (!existsSync(src)) { srcProblems.push(`source missing: ${file}`); continue; }
  const html = readFileSync(src, 'utf8');
  let m;
  ATTR_RE.lastIndex = 0;
  while ((m = ATTR_RE.exec(html))) {
    const raw = m[1];
    if (/^(https?:|mailto:|data:|#|tel:)/i.test(raw)) continue;
    const [pathOnly] = raw.split('#');
    if (!pathOnly) continue;
    const target = resolve(dirname(src), pathOnly);
    if (!existsSync(target)) srcProblems.push(`${file} -> ${raw} (MISSING in source)`);
  }
}

/* Duplicate id check */
for (const file of htmlFiles) {
  const html = readFileSync(join(root, file), 'utf8');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]);
  const dupes = ids.filter((v, i) => ids.indexOf(v) !== i);
  if (dupes.length) problems.push(`${file} -> duplicate ids: ${[...new Set(dupes)].join(', ')}`);
}

console.log(`checked ${checked} relative references across ${htmlFiles.length} pages`);
if (problems.length) {
  console.log('\nBUILD PROBLEMS:');
  problems.forEach((p) => console.log('  - ' + p));
} else console.log('build: all references resolve');
if (srcProblems.length) {
  console.log('\nSOURCE PROBLEMS:');
  srcProblems.forEach((p) => console.log('  - ' + p));
} else console.log('source: all references resolve');
