#!/usr/bin/env node
/**
 * scripts/check-bank-writers.mjs
 *
 * Read-only CI gate: no live script may issue a direct write to a
 * data/questions/** or static/data/questions/** path literal (or template).
 * Those writes belong in scripts/lib/write-question-bank.mjs, with
 * scripts/sync-static-copy.mjs as the incremental static-only exception and
 * the legacy source-bank writers listed below as migration debt.
 *
 * Archived scripts under scripts/_retired/ are not live writers and are
 * deliberately not scanned. Indirect writes through an aliased variable are
 * outside this literal-path rule; migrate those writers to the wrapper.
 *
 * Usage: node scripts/check-bank-writers.mjs
 * Exits 1 and prints file:line for every non-allowlisted hit.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const ALLOWLIST = new Map([
  ['scripts/lib/write-question-bank.mjs', 'sanctioned validation/mirror/artifact wrapper'],
  ['scripts/sync-static-copy.mjs', 'sanctioned static mirror regeneration'],
  ['scripts/add-cca-f-scenario-calibration.mjs', 'legacy source-bank writer; static write delegated to syncStaticMirror'],
  ['scripts/add-model-and-pipeline-questions.mjs', 'legacy source-bank writer; static write delegated to syncStaticMirror'],
  ['scripts/apply-cca-f-format-review.mjs', 'legacy source-bank writer; static write delegated to syncStaticMirror'],
  ['scripts/clean-question-prompts.mjs', 'legacy source-bank writer; static write delegated to syncStaticMirror'],
  ['scripts/import-document-questions.mjs', 'legacy source-bank writer; static write delegated to syncStaticMirror'],
  ['scripts/map-certyiq-architect-domains.mjs', 'legacy source-bank writer; static write delegated to syncStaticMirror'],
  ['.agent/cert-prep-curator/deduplicate.mjs', 'legacy source-bank writer; static write delegated to syncStaticMirror'],
  ['.agent/cert-prep-curator/extract-materials.mjs', 'legacy source-bank writer; static write delegated to syncStaticMirror']
]);

const WRITE_CALL = /\b(?:writeFile|writeFileSync|writeTextFile)\s*\(/g;
const BANK_PATH = /(?:static\/data\/questions|data\/questions)(?:[/\\]|\$\{|['"`])/;

function walk(dir, recursive) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive && entry.name !== '_retired') files.push(...walk(full, true));
      continue;
    }
    if (entry.name.endsWith('.mjs')) files.push(full);
  }
  return files;
}

function callText(source, parenIndex) {
  let depth = 0;
  const end = Math.min(source.length, parenIndex + 1000);
  for (let index = parenIndex; index < end; index++) {
    if (source[index] === '(') depth++;
    else if (source[index] === ')' && --depth === 0) return source.slice(parenIndex, index + 1);
  }
  return source.slice(parenIndex, end);
}

const files = [
  ...walk(path.join(rootDir, 'scripts'), true),
  ...walk(path.join(rootDir, '.agent/cert-prep-curator'), false)
].sort();

const hits = [];
for (const file of files) {
  const relative = path.relative(rootDir, file);
  if (ALLOWLIST.has(relative)) continue;
  const source = fs.readFileSync(file, 'utf8');
  WRITE_CALL.lastIndex = 0;
  let match;
  while ((match = WRITE_CALL.exec(source)) !== null) {
    const parenIndex = match.index + match[0].length - 1;
    if (!BANK_PATH.test(callText(source, parenIndex))) continue;
    const line = source.slice(0, match.index).split('\n').length;
    hits.push(`${relative}:${line}: direct write to a question-bank path outside the sanctioned writers`);
  }
}

console.log('=== QUESTION BANK WRITER POLICY CHECK ===');
console.log(`Scanned ${files.length} .mjs file(s); ${ALLOWLIST.size} allowlisted writer(s).`);
if (hits.length) {
  for (const hit of hits) console.error(`FAIL ${hit}`);
  console.error(`Found ${hits.length} illegal direct bank write(s).`);
  process.exit(1);
}
console.log('PASS: no non-allowlisted direct writes to data/questions/** or static/data/questions/**.');
