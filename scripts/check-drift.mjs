#!/usr/bin/env node
/**
 * scripts/check-drift.mjs
 *
 * Read-only CI gate. For every exam whose source bank has a tracked static
 * mirror, assert that the mirror contains exactly the published subset of the
 * source bank. When built browser shards are present (public/ is gitignored),
 * assert that questions.json / mock-pool.json match the published / mock pools
 * produced by build-browser-artifacts.mjs.
 *
 * Usage: node scripts/check-drift.mjs
 * Exits non-zero on any mismatch.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publishedQuestionsForExam, mockQuestionsForExam } from './browser-question-pool.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const questionRoot = path.join(rootDir, 'data/questions');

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

const rows = [];
const failures = [];
let mirrorsChecked = 0;

for (const examId of sourceExamIds()) {
  const staticFile = path.join(rootDir, `static/data/questions/${examId}/questions.json`);
  if (!fs.existsSync(staticFile)) {
    rows.push({ exam: examId, source: '-', static: '-', public: '-', result: 'SKIP (no static mirror)' });
    continue;
  }

  mirrorsChecked++;
  const problems = [];
  let sourceCount = '-';
  let staticStatus = '-';
  let publicStatus = 'n/a';

  try {
    const source = readJson(path.join(questionRoot, examId, 'questions.json'));
    if (!Array.isArray(source)) throw new Error('source root is not an array');
    sourceCount = String(source.length);

    const published = JSON.stringify(publishedQuestionsForExam(source, examId));
    const mock = JSON.stringify(mockQuestionsForExam(source, examId));

    const actual = JSON.stringify(readJson(staticFile));
    staticStatus = actual === published ? 'match' : 'MISMATCH';
    if (actual !== published) problems.push('static/questions.json != published subset');

    const outDir = path.join(rootDir, `public/data/exams/${examId}`);
    if (fs.existsSync(outDir) && fs.statSync(outDir).isDirectory()) {
      publicStatus = 'match';
      for (const [file, expected, label] of [
        ['questions.json', published, 'public/questions.json'],
        ['mock-pool.json', mock, 'public/mock-pool.json']
      ]) {
        const outFile = path.join(outDir, file);
        if (!fs.existsSync(outFile)) {
          publicStatus = 'MISMATCH';
          problems.push(`${label} missing`);
        } else if (JSON.stringify(readJson(outFile)) !== expected) {
          publicStatus = 'MISMATCH';
          problems.push(`${label} != ${file === 'questions.json' ? 'published' : 'mock'} pool`);
        }
      }
    }
  } catch (error) {
    staticStatus = 'ERROR';
    problems.push(`unreadable JSON: ${error.message}`);
  }

  rows.push({ exam: examId, source: sourceCount, static: staticStatus, public: publicStatus, result: problems.length ? 'FAIL' : 'OK' });
  if (problems.length) failures.push(`[${examId}] ${problems.join('; ')}`);
}

console.log('=== STATIC / PUBLISHED QUESTION DRIFT CHECK ===');
console.log(`Exam                 Source  Static    Public    Result`);
for (const row of rows) {
  console.log(
    `${row.exam.padEnd(20)} ${row.source.padEnd(7)} ${row.static.padEnd(9)} ${row.public.padEnd(9)} ${row.result}`
  );
}
for (const failure of failures) console.error(failure);
console.log(`Checked ${mirrorsChecked} static mirror(s); ${failures.length} mismatch(es).`);

if (failures.length) process.exit(1);
