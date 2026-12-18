#!/usr/bin/env node
/**
 * Static smoke test.
 *
 * Unit tests cover the simulation; this covers the thing that actually breaks
 * on a booth laptop — a renamed file, a missing asset, a page that references a
 * module which is not there. It runs in CI with no browser.
 */

import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize } from 'node:path';

const root = normalize(join(dirname(fileURLToPath(import.meta.url)), '..'));

const failures = [];
const checks = [];

function check(name, condition, detail = '') {
  checks.push({ name, ok: Boolean(condition), detail });
  if (!condition) failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
}

async function exists(relative) {
  try {
    await access(join(root, relative));
    return true;
  } catch {
    return false;
  }
}

const html = await readFile(join(root, 'index.html'), 'utf8');

for (const id of [
  'stage',
  'hud',
  'hud-score',
  'hud-heat',
  'screen-attract',
  'screen-result',
  'screen-board',
  'btn-play',
  'btn-again',
  'btn-save',
  'name-input',
  'board-body',
]) {
  check(`index.html exposes #${id}`, html.includes(`id="${id}"`));
}

const moduleRefs = [...html.matchAll(/(?:src|href)="([^"?]+\.(?:js|css|svg))(?:\?[^"]*)?"/g)].map((match) => match[1]);
check('index.html references at least one module and one stylesheet', moduleRefs.length >= 3, moduleRefs.join(', '));

for (const ref of moduleRefs) {
  check(`asset exists: ${ref}`, await exists(ref.replace(/^\.\//, '')));
}

const entry = await readFile(join(root, 'src/main.js'), 'utf8');
const imports = [...entry.matchAll(/from\s+'(\.\.?\/[^']+)'/g)].map((match) => match[1]);
for (const spec of imports) {
  const target = join('src', spec);
  check(`import resolves: ${spec}`, await exists(target));
}

const readme = await readFile(join(root, 'README.md'), 'utf8');
check('README explains how to run the demo', /python3 -m http\.server|npm start|open index\.html/i.test(readme));
check('README documents the tests', /npm test|node --test/.test(readme));

const license = await readFile(join(root, 'LICENSE'), 'utf8');
check('LICENSE is MIT', /MIT License/.test(license));

const css = await readFile(join(root, 'styles.css'), 'utf8');
check('styles define the HUD layer', css.includes('.hud') && css.includes('.screen'));

const report = checks.map((entryCheck) => `${entryCheck.ok ? 'PASS' : 'FAIL'}  ${entryCheck.name}`);
console.log(report.join('\n'));
console.log(`\n${checks.length - failures.length}/${checks.length} static checks passed`);

if (failures.length > 0) {
  console.error('\nFailures:');
  for (const failure of failures) console.error(` - ${failure}`);
  process.exitCode = 1;
}
