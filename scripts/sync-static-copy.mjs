#!/usr/bin/env node
/**
 * scripts/sync-static-copy.mjs
 *
 * Idempotent regeneration of tracked static question mirrors from the published
 * subset of each source bank (data/questions/<id>/questions.json).
 *
 * Usage:
 *   node scripts/sync-static-copy.mjs             # Dry run (default)
 *   node scripts/sync-static-copy.mjs --write     # Apply changes to static mirrors
 *   node scripts/sync-static-copy.mjs --json      # Emit a JSON manifest
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publishedQuestionsForExam } from './browser-question-pool.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const questionRoot = path.join(rootDir, 'data/questions');

const isWrite = process.argv.includes('--write');
const isJson = process.argv.includes('--json');
const log = (...args) => { if (!isJson) console.log(...args); };

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function sourceExamIds() {
  if (!fs.existsSync(questionRoot)) return [];
  return fs.readdirSync(questionRoot).filter(name =>
    fs.statSync(path.join(questionRoot, name)).isDirectory() &&
    fs.existsSync(path.join(questionRoot, name, 'questions.json'))
  );
}

const planned = [];
const errors = [];

for (const examId of sourceExamIds()) {
  const staticFile = path.join(rootDir, `static/data/questions/${examId}/questions.json`);
  if (!fs.existsSync(staticFile)) continue;

  try {
    const source = readJson(path.join(questionRoot, examId, 'questions.json'));
    if (!Array.isArray(source)) throw new Error('source root is not an array');
    const published = publishedQuestionsForExam(source, examId);
    const current = JSON.parse(fs.readFileSync(staticFile, 'utf8'));
    const matches = JSON.stringify(current) === JSON.stringify(published);
    planned.push({ examId, staticFile, published, count: published.length, matches, sourceCount: source.length });
  } catch (error) {
    errors.push({ examId, error: error.message });
  }
}

const wouldChange = planned.filter(entry => !entry.matches).map(entry => entry.examId);
const manifest = {
  dryRun: !isWrite,
  mirrors: planned.length,
  sourceQuestions: planned.reduce((sum, entry) => sum + entry.sourceCount, 0),
  publishedQuestions: planned.reduce((sum, entry) => sum + entry.count, 0),
  inSync: planned.filter(entry => entry.matches).map(entry => entry.examId),
  wouldChange,
  changed: isWrite ? wouldChange : [],
  errors
};

log('=== STATIC MIRROR SYNC ===');
log(`Mirrors found: ${manifest.mirrors}`);
for (const entry of planned) {
  log(`[${entry.examId}] source ${entry.sourceCount} -> published ${entry.count}: ${entry.matches ? 'in sync' : 'WOULD CHANGE'}`);
}
for (const error of errors) log(`[${error.examId}] ERROR: ${error.error}`);

if (isJson) console.log(JSON.stringify(manifest, null, 2));

if (errors.length) {
  console.error(`FATAL: ${errors.length} mirror(s) could not be read or parsed. Aborting.`);
  process.exit(1);
}

if (isWrite) {
  if (wouldChange.length === 0) {
    log('NOTICE: 0 mirror(s) differ. Nothing to write.');
  } else {
    log(`Applying changes to ${wouldChange.length} mirror(s)...`);
    for (const entry of planned.filter(item => !item.matches)) {
      fs.writeFileSync(entry.staticFile, `${JSON.stringify(entry.published, null, 2)}\n`);
      log(`[${entry.examId}] wrote ${entry.count} published questions to ${path.relative(rootDir, entry.staticFile)}`);
    }
    log(`Sync complete: ${wouldChange.length} mirror(s) updated.`);
  }
} else {
  log(`DRY RUN COMPLETE: ${wouldChange.length} exam(s) would change. No files modified. Run with --write to apply changes.`);
}
