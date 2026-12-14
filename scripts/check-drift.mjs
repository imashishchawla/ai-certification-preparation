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
 * Also lints the published cca-f question count in README.md, the cca-f exam
 * page, its shared revision page, data/exams.toml and the exam layout against
 * the count measured from data/questions/cca-f/questions.json. HTML counts are
 * rendered through themes/retro-prep/layouts/partials/published-question-count.html
 * (or its shortcode equivalent); README keeps a checkable marker because Hugo
 * does not render README.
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
const ccaFQuestionsFile = path.join(questionRoot, 'cca-f/questions.json');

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

/* ── Published-count lint ─────────────────────────────────────────────────── */

export const COUNT_FILES = {
  'README.md': path.join(rootDir, 'README.md'),
  'content/exams/cca-f/_index.md': path.join(rootDir, 'content/exams/cca-f/_index.md'),
  'content/exams/cca-f/shared/e808b0b0be6127fdf03d91e4/index.md': path.join(
    rootDir, 'content/exams/cca-f/shared/e808b0b0be6127fdf03d91e4/index.md'
  ),
  'data/exams.toml': path.join(rootDir, 'data/exams.toml'),
  'themes/retro-prep/layouts/_default/exam.html': path.join(rootDir, 'themes/retro-prep/layouts/_default/exam.html')
};

const SHORTCODE_FILE = path.join(rootDir, 'themes/retro-prep/layouts/shortcodes/published-question-count.html');
const PARTIAL_FILE = path.join(rootDir, 'themes/retro-prep/layouts/partials/published-question-count.html');
const README_MARKER_RE = /<!--\s*published-count:\s*cca-f=(\d+)[^>]*-->/i;
const WEEKLY_METRICS_RE = /<!-- WEEKLY-METRICS:START -->[\s\S]*?<!-- WEEKLY-METRICS:END -->/g;
const COUNT_CHECK_RE = /<!--\s*count-check:\s*(?:cca-f\s*=\s*)?(\d[\d,]*)\s*-->/gi;
const SHORTCODE_RE = /\{\{\s*<\s*published-question-count\b[^>]*>}}/gi;
const QUESTION_CONTEXT_RE = /(questions?|practice|\bQs\b|published)/i;
const COMMA_NUMBER_RE = /\d{1,3}(?:,\d{3})+/g;

export function measureCcaFPublishedCount(questions) {
  if (!Array.isArray(questions)) throw new Error('question bank is not an array');
  return questions.filter(question => question.status === 'ready').length;
}

function formatCount(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function lineAt(text, index) {
  return text.slice(0, Math.max(index, 0)).split('\n').length;
}

function lineOf(text, pattern) {
  const match = text.match(pattern);
  return match ? lineAt(text, match.index) : 1;
}

/** Find comma-grouped numbers on lines that talk about questions. */
function numericIssues(text, expected, { requireContext = true } = {}) {
  const issues = [];
  const normalized = text.replace(/%2C/gi, ',');
  normalized.split('\n').forEach((line, index) => {
    if (requireContext && !QUESTION_CONTEXT_RE.test(line)) return;
    for (const match of line.matchAll(COMMA_NUMBER_RE)) {
      const value = Number(match[0].replace(/,/g, ''));
      if (value !== expected) issues.push(`${index + 1}: ${match[0]} expected ${formatCount(expected)}`);
    }
  });
  return issues;
}

/**
 * Pure, importable count lint. Override `readFile` / `files` to run it against
 * an in-memory fixture; failures are returned as "file:line message" strings.
 */
export function lintPublishedCounts({
  files = COUNT_FILES,
  readFile = file => fs.readFileSync(file, 'utf8'),
  existsFile = file => fs.existsSync(file),
  expected
} = {}) {
  const expectedCount = expected === undefined
    ? measureCcaFPublishedCount(JSON.parse(readFile(ccaFQuestionsFile)))
    : Number(expected);
  const rows = [];
  const failures = [];

  const emit = (file, value, mechanism, issues) => {
    rows.push({
      file,
      value: String(value),
      expected: String(expectedCount),
      mechanism,
      result: issues.length ? 'FAIL' : 'OK'
    });
    for (const issue of issues) failures.push(`${file}:${issue}`);
  };

  for (const [label, file] of Object.entries(files)) {
    let text;
    try {
      text = readFile(file);
    } catch (error) {
      emit(label, '-', 'unreadable', [`1 unreadable: ${error.message}`]);
      continue;
    }

    const issues = [];
    let value = '-';
    let mechanism = 'none';

    if (label === 'data/exams.toml') {
      let inCcaF = false;
      text.split('\n').forEach((line, index) => {
        if (/^\s*\[\[exams\]\]\s*$/.test(line)) inCcaF = false;
        if (/^\s*id\s*=\s*"cca-f"\s*$/.test(line)) inCcaF = true;
        if (!inCcaF) return;
        const match = line.match(/^\s*questions\s*=\s*(\d+)\s*$/);
        if (!match) return;
        value = Number(match[1]);
        mechanism = 'exams.toml cache';
        if (value !== expectedCount) {
          issues.push(`${index + 1}: questions = ${value} expected ${expectedCount}`);
        }
      });
      if (mechanism === 'none') issues.push('1 missing questions = value for cca-f');
    } else {
      // Weekly metrics aggregate all tracks. Keep line numbers for the CCA-F lint.
      const countText = label === 'README.md'
        ? text.replace(WEEKLY_METRICS_RE, block => block.replace(/[^\n]/g, ''))
        : text;
      issues.push(...numericIssues(countText, expectedCount));

      if (label === 'README.md') {
        const marker = text.match(README_MARKER_RE);
        if (!marker) {
          issues.push('1 missing published-count marker for cca-f');
        } else {
          value = Number(marker[1]);
          mechanism = 'marker + literal';
          if (value !== expectedCount) {
            issues.push(`${lineOf(text, README_MARKER_RE)}: marker cca-f=${value} expected ${expectedCount}`);
          }
        }
      } else if (label.endsWith('.md')) {
        const shortcodes = text.match(SHORTCODE_RE) || [];
        const markers = [...text.matchAll(COUNT_CHECK_RE)];
        if (shortcodes.length) {
          value = expectedCount;
          mechanism = 'shortcode → partial';
          if (!existsFile(SHORTCODE_FILE)) issues.push('1 shortcode file missing');
          if (!existsFile(PARTIAL_FILE)) issues.push('1 partial file missing');
        } else if (markers.length) {
          value = Number(markers[0][1].replace(/,/g, ''));
          mechanism = 'count-check marker';
        } else {
          issues.push('1 no published-question-count shortcode or count-check marker');
        }
        for (const marker of markers) {
          const markerValue = Number(marker[1].replace(/,/g, ''));
          if (markerValue !== expectedCount) {
            issues.push(`${lineAt(text, marker.index)}: count-check ${marker[1]} expected ${formatCount(expectedCount)}`);
          }
        }
      } else {
        // Hugo layout: must call the computed partial, never the TOML cache.
        if (/\$exam\.questions\b/.test(text)) {
          issues.push(`${lineOf(text, /\$exam\.questions\b/)}: uses $exam.questions hardcode`);
        }
        if (/partial\s+"published-question-count\.html"/.test(text)) {
          value = expectedCount;
          mechanism = 'computed partial';
        } else {
          issues.push('1 does not call published-question-count.html');
        }
        if (!existsFile(PARTIAL_FILE)) issues.push('1 partial file missing');
      }
    }

    emit(label, value, mechanism, issues);
  }

  return { expected: expectedCount, rows, failures };
}

/* ── Static / public parity check (unchanged behaviour) ──────────────────── */

function checkDrift() {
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

  const countResult = lintPublishedCounts();
  console.log('');
  console.log(`=== PUBLISHED QUESTION COUNT LINT (cca-f, expected ${formatCount(countResult.expected)}) ===`);
  console.log(`File                                                      Value   Expected  Mechanism           Result`);
  for (const row of countResult.rows) {
    console.log(
      `${row.file.padEnd(56)} ${row.value.padEnd(7)} ${row.expected.padEnd(9)} ${row.mechanism.padEnd(19)} ${row.result}`
    );
  }
  failures.push(...countResult.failures);

  for (const failure of failures) console.error(failure);
  console.log(`Checked ${mirrorsChecked} static mirror(s); ${failures.length} mismatch(es).`);

  if (failures.length) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  checkDrift();
}
