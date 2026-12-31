#!/usr/bin/env node
// Guards the hand-maintained dark palette remap in src/index.css.
//
// The UI relies on Tailwind palette utilities everywhere; dark mode remaps the palette CSS
// variables in `.dark` instead of adding a `dark:` class to each element. A palette utility whose
// shade is missing from that map silently keeps its light color and can become unreadable. This
// script scans the web sources for palette color utilities and fails when a shade is neither in
// the `.dark` map nor in the explicit allowlist below.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'src');
const cssPath = join(srcDir, 'index.css');
const css = readFileSync(cssPath, 'utf8');

const PALETTES =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';

// Shade pairs deliberately left on Tailwind's defaults: solid mid accents and borders that stay
// legible on dark surfaces (hover:bg-red-500, bg-sky-600 buttons, kind accent bars, ...).
const ALLOWLIST = new Set([
  'red-500',
  'red-600',
  'amber-500',
  'emerald-500',
  'sky-500',
  'sky-600',
  'blue-500',
  'violet-500',
  'rose-500',
]);

const mappedShades = new Set();
for (const match of css.matchAll(/--color-([a-z]+)-(\d{2,3}):/g)) {
  mappedShades.add(`${match[1]}-${match[2]}`);
}

// Utility selectors explicitly overridden under `.dark` (for example `.dark .bg-white\/80`).
const mappedUtilities = new Set();
for (const match of css.matchAll(/\.dark\s+\.((?:\\.|[^\s{:])+)/g)) {
  const name = match[1].replace(/\\(.)/g, '$1').replace(/:hover$/, '');
  mappedUtilities.add(name);
}
// `text-white` is always white text on a solid accent and must not follow the surface remap.
mappedUtilities.add('text-white');

const COLOR_UTILITY = new RegExp(
  String.raw`(?<![A-Za-z0-9_-])(?:[a-z0-9-]+:)*(?:text|bg|border|ring|fill|stroke|from|via|to|divide|outline|decoration|accent|caret)(?:-[trblxyse])?-(?:${PALETTES})-(\d{2,3})(?:\/\d{1,3})?(?![A-Za-z0-9_-])`,
  'g',
);
const PALETTE_NAME = /-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(\d{2,3})/;
const WHITE_UTILITY = new RegExp(
  String.raw`(?<![A-Za-z0-9_-])(?:[a-z0-9-]+:)*(?:text|bg|border|ring|fill|stroke|from|via|to|divide|outline|decoration|accent|caret)(?:-[trblxyse])?-(white|black)(?:\/\d{1,3})?(?![A-Za-z0-9_-])`,
  'g',
);

function* sourceFiles(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      yield* sourceFiles(full);
    } else if (/\.(ts|tsx|css)$/.test(entry)) {
      yield full;
    }
  }
}

function scanLine(line) {
  const found = [];
  for (const match of line.matchAll(COLOR_UTILITY)) {
    const token = match[0];
    const pair = token.match(PALETTE_NAME);
    if (!pair) continue;
    const shade = `${pair[1]}-${pair[2]}`;
    if (mappedShades.has(shade) || ALLOWLIST.has(shade)) continue;
    found.push(
      `${token} uses ${shade}, which has no dark-mode mapping ` +
        `(add --color-${shade} in .dark or allowlist ${shade})`,
    );
  }
  for (const match of line.matchAll(WHITE_UTILITY)) {
    const token = match[0];
    if (mappedUtilities.has(token)) continue;
    found.push(
      `${token} has no dark-mode mapping ` +
        `(add .dark .${token.replaceAll('/', '\\/')} in src/index.css or allowlist it)`,
    );
  }
  return found;
}

// Self-check: the scanner must flag an unmapped palette shade and an unmapped white utility.
const selfCheck = scanLine('bg-fuchsia-600 bg-white/90');
if (
  !selfCheck.some((problem) => problem.includes('fuchsia-600')) ||
  !selfCheck.some((problem) => problem.includes('bg-white/90'))
) {
  console.error('Dark theme palette check self-test failed.');
  process.exit(1);
}

const problems = [];
for (const file of sourceFiles(srcDir)) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trimStart().startsWith('*') || line.trimStart().startsWith('//')) continue;
    for (const problem of scanLine(line)) {
      problems.push(`${relative(root, file)}:${i + 1}: ${problem}`);
    }
  }
}

if (problems.length > 0) {
  console.error('Dark theme palette check failed:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log('Dark theme palette check passed.');
