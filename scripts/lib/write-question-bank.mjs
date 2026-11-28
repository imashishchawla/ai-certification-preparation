#!/usr/bin/env node
/**
 * scripts/lib/write-question-bank.mjs
 *
 * The single sanctioned path for changing a tracked question bank. Validation
 * happens before any file is touched; the published subset mirror is rebuilt
 * from bank records (never from the full bank) and browser artifacts are
 * regenerated so the static/public drift gates stay green. Bank and mirror
 * commits use a temp file + rename in their own directory.
 *
 *   import { writeQuestionBank, syncStaticMirror } from './lib/write-question-bank.mjs';
 *
 * Incremental legacy writers should call syncStaticMirror(examId) after they
 * finish their source-bank write; they must never write static/ themselves.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateQuestionBank } from '../question-validation.mjs';
import { publishedQuestionsForExam } from '../browser-question-pool.mjs';

const libDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(libDir, '../..');
const buildArtifacts = path.join(rootDir, 'scripts/build-browser-artifacts.mjs');

let tempCounter = 0;

function bankFile(examId) {
  return path.join(rootDir, 'data/questions', examId, 'questions.json');
}

function mirrorFile(examId) {
  return path.join(rootDir, 'static/data/questions', examId, 'questions.json');
}

function relative(file) {
  return path.relative(rootDir, file);
}

function readBank(file) {
  if (!fs.existsSync(file)) throw new Error(`Question bank not found: ${relative(file)}`);
  let records;
  try {
    records = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Unable to parse question bank ${relative(file)}: ${error.message}`);
  }
  if (!Array.isArray(records)) throw new Error(`Question bank root must be an array: ${relative(file)}`);
  return records;
}

function stage(target, contents) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = path.join(
    path.dirname(target),
    `.${path.basename(target)}.${process.pid}.${Date.now()}.${tempCounter++}.tmp`
  );
  fs.writeFileSync(temp, contents);
  return temp;
}

function discard(...temps) {
  for (const temp of temps) {
    if (temp) fs.rmSync(temp, { force: true });
  }
}

function formatBank(records) {
  return `${JSON.stringify(records, null, 2)}\n`;
}

/**
 * Regenerate one tracked static mirror from the published subset of its source
 * bank. Read-only with respect to data/questions; atomic for the mirror file.
 * Mirrors that do not exist are skipped (matching sync-static-copy.mjs).
 *
 * @returns {{examId: string, file: string, source: number, published: number, changed: boolean, skipped?: boolean}}
 */
export function syncStaticMirror(examId) {
  if (typeof examId !== 'string' || !examId) throw new Error('syncStaticMirror: examId must be a non-empty string');
  const target = mirrorFile(examId);
  if (!fs.existsSync(target)) {
    return { examId, file: relative(target), source: 0, published: 0, changed: false, skipped: true };
  }
  const records = readBank(bankFile(examId));
  const published = publishedQuestionsForExam(records, examId);
  const contents = formatBank(published);
  const existing = fs.readFileSync(target, 'utf8');
  if (existing === contents) {
    return { examId, file: relative(target), source: records.length, published: published.length, changed: false };
  }
  let temp;
  try {
    temp = stage(target, contents);
    fs.renameSync(temp, target);
  } catch (error) {
    discard(temp);
    throw new Error(`syncStaticMirror(${examId}): could not update ${relative(target)}: ${error.message}`);
  }
  return { examId, file: relative(target), source: records.length, published: published.length, changed: true };
}

/**
 * Validate, mirror, rebuild artifacts, then atomically commit a bank write.
 *
 * The bank is renamed immediately before the artifact build because
 * build-browser-artifacts.mjs reads the bank from disk; if that build fails the
 * original bank is restored atomically and the staged mirror is discarded. No
 * file is written when validation fails.
 *
 * @param {{examId: string, records: unknown[]}} options
 * @returns {{examId: string, records: number, published: number, changedFiles: string[]}}
 */
export function writeQuestionBank({ examId, records } = {}) {
  if (typeof examId !== 'string' || !examId) throw new Error('writeQuestionBank: examId must be a non-empty string');
  if (!Array.isArray(records)) throw new Error(`writeQuestionBank(${examId}): records must be an array`);

  // (a) Validate before touching anything on disk.
  const errors = validateQuestionBank(records, examId, { strictMigration: true });
  if (errors.length) {
    throw new Error(
      `writeQuestionBank(${examId}): refusing to write; ${errors.length} validation error(s):\n  - ${errors.join('\n  - ')}`
    );
  }

  // (b) Derive the published subset with the same filter the drift gate uses.
  const published = publishedQuestionsForExam(records, examId);
  const targetBank = bankFile(examId);
  const targetMirror = mirrorFile(examId);
  const bankContents = formatBank(records);
  const mirrorExists = fs.existsSync(targetMirror);
  const mirrorContents = formatBank(published);
  const originalBank = fs.existsSync(targetBank) ? fs.readFileSync(targetBank, 'utf8') : null;
  const originalMirror = mirrorExists ? fs.readFileSync(targetMirror, 'utf8') : null;
  const bankChanged = originalBank !== bankContents;
  const mirrorChanged = mirrorExists && originalMirror !== mirrorContents;

  // Stage both files first; commits are the only mutable operations.
  const stagedBank = stage(targetBank, bankContents);
  const stagedMirror = mirrorExists && mirrorChanged ? stage(targetMirror, mirrorContents) : null;
  let bankCommitted = false;
  let mirrorCommitted = false;
  try {
    fs.renameSync(stagedBank, targetBank);
    bankCommitted = true;

    // (c) Rebuild public artifacts from the new bank, or the drift gate fails.
    const build = spawnSync(process.execPath, [buildArtifacts, examId], {
      cwd: rootDir,
      encoding: 'utf8'
    });
    if (build.stdout) process.stdout.write(build.stdout);
    if (build.stderr) process.stderr.write(build.stderr);
    if (build.error) throw new Error(`artifact build could not start: ${build.error.message}`);
    if (build.status !== 0) throw new Error(`artifact build exited with ${build.status}`);

    // (d) Commit the published mirror last; both writes were staged atomically.
    if (stagedMirror) {
      fs.renameSync(stagedMirror, targetMirror);
      mirrorCommitted = true;
    }
  } catch (error) {
    discard(stagedBank, stagedMirror);
    if (bankCommitted) {
      if (originalBank === null) fs.rmSync(targetBank, { force: true });
      else {
        const rollback = stage(targetBank, originalBank);
        fs.renameSync(rollback, targetBank);
      }
    }
    throw new Error(
      `writeQuestionBank(${examId}): write failed after validation (${mirrorCommitted ? 'bank and mirror committed' : 'changes rolled back'}): ${error.message}`
    );
  }

  // (e) Summary.
  const changedFiles = [];
  if (bankChanged) changedFiles.push(relative(targetBank));
  if (mirrorChanged) changedFiles.push(relative(targetMirror));
  changedFiles.push(`public/data/exams/${examId}/questions.json`);
  changedFiles.push(`public/data/exams/${examId}/mock-pool.json`);
  changedFiles.push(`public/data/exams/${examId}/manifest.json`);
  console.log(
    `[write-question-bank] ${examId}: ${records.length} record(s), ${published.length} published; ` +
      `${changedFiles.length} file(s) written (${changedFiles.join(', ')}).`
  );
  return { examId, records: records.length, published: published.length, changedFiles };
}
