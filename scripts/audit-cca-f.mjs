#!/usr/bin/env node
/**
 * scripts/audit-cca-f.mjs
 *
 * READ-ONLY warning-budget scanner for Phase 1 Track B. It measures the
 * documented B defect classes against the source bank and the section map,
 * then (optionally) compares them with upper bounds in
 * plan/cca-f-warning-budget.json. Budgets may decline over time: a metric only
 * fails when it is ABOVE its budget. Equal or below always passes.
 *
 * This script never writes. It only calls fs.readFileSync / fs.existsSync;
 * no data/questions/**, static/**, or public/** file is opened for writing.
 *
 * Usage:
 *   node scripts/audit-cca-f.mjs                     human report
 *   node scripts/audit-cca-f.mjs --json              machine report
 *   node scripts/audit-cca-f.mjs --budget            compare with committed budget
 *   node scripts/audit-cca-f.mjs --budget /tmp/x.json
 *   node scripts/audit-cca-f.mjs --json --budget     machine report + budget result
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const questionsFile = path.join(rootDir, 'data/questions/cca-f/questions.json');
const sectionMapFile = path.join(rootDir, 'data/objectives/cca-f-section-map.json');
const defaultBudgetFile = path.join(rootDir, 'plan/cca-f-warning-budget.json');

const AUDIT_GUIDE = 'plan/cca-f-exam-director-audit-2026-10-17.md';
const AUDIT_DEFECT_CODES = new Set([
  'exam-scope-or-key',
  'ambiguous-answer-key',
  'malformed-source',
  'answer-key-conflict',
  'duplicate'
]);
// P0.4 kept these three audit IDs in the practice pool (status === 'ready').
const AUDIT_FLAGGED_IDS = new Set([
  'cca-f-prep-046',
  'cca-f-calm-016',
  'cca-f-prep-162'
]);

const CORRECT_LABEL_RE = /- \*\*([A-D])\*\* \(correct\)/g;
const WHY_LABEL_RE = /\*\*Why ([A-D]):/g;

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function parseArgs(argv) {
  const args = { json: false, budget: null, budgetFile: defaultBudgetFile };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      args.json = true;
    } else if (arg === '--budget') {
      args.budget = true;
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args.budgetFile = path.resolve(next);
        i++;
      }
    } else if (arg.startsWith('--budget=')) {
      args.budget = true;
      args.budgetFile = path.resolve(arg.slice('--budget='.length));
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/audit-cca-f.mjs [--json] [--budget [file]]');
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return args;
}

/** All matched letters, so multi-label edge cases stay visible. */
function labelLetters(text, pattern) {
  const matches = [...(text || '').matchAll(pattern)];
  return matches.map(match => match[1]);
}

export function measure(questions, sectionMap) {
  if (!Array.isArray(questions)) throw new Error('question bank is not an array');

  const published = questions.filter(q => q.status === 'ready');
  const mockEligible = questions.filter(q => Boolean(q.mockEligible));
  const approvedAndMock = questions.filter(
    q => q.status === 'ready' && q.reviewStatus === 'approved' && q.mockEligible
  );

  const letterLabel = questions.filter(q => {
    const letters = labelLetters(q.explanation, CORRECT_LABEL_RE);
    return letters.some(letter => letter !== q.correct);
  }).map(q => ({
    id: q.id,
    key: q.correct,
    labels: labelLetters(q.explanation, CORRECT_LABEL_RE),
    status: q.status,
    reviewStatus: q.reviewStatus,
    mockEligible: Boolean(q.mockEligible)
  }));

  const whyLabel = questions.filter(q => {
    const letters = labelLetters(q.explanation, WHY_LABEL_RE);
    return letters.some(letter => letter !== q.correct);
  }).map(q => ({ id: q.id, key: q.correct, labels: labelLetters(q.explanation, WHY_LABEL_RE), status: q.status }));

  const mappedSections = new Set((sectionMap?.mappings || []).map(entry => entry.section));
  const publishedWithoutSection = published.filter(q => !q.section).length;
  const publishedWithUnmappedSection = published.filter(q => q.section && !mappedSections.has(q.section)).length;

  const auditFlagged = questions.filter(q =>
    AUDIT_FLAGGED_IDS.has(q.id) ||
    (q.qualityReview?.guide === AUDIT_GUIDE && AUDIT_DEFECT_CODES.has(q.qualityReview.code))
  );
  const practicePoolFlagged = auditFlagged
    .filter(q => q.status === 'ready')
    .map(q => q.id);

  const withEvidence = questions.filter(q => Object.hasOwn(q, 'evidence'));
  const withObjective = questions.filter(q => Object.hasOwn(q, 'objective') && q.objective);

  return {
    generatedAt: new Date().toISOString().slice(0, 10),
    bank: questionsFile.replace(`${rootDir}/`, ''),
    counts: {
      totalRecords: questions.length,
      published: published.length,
      quarantined: questions.filter(q => q.status === 'quarantined').length,
      mockEligible: mockEligible.length,
      approvedAndMock: approvedAndMock.length
    },
    letterLabelDefects: {
      total: letterLabel.length,
      published: letterLabel.filter(row => row.status === 'ready').length,
      mockEligible: letterLabel.filter(row => row.mockEligible).length,
      multipleCorrectLabels: letterLabel.filter(row => row.labels.length > 1).length,
      ids: letterLabel.map(row => row.id),
      records: letterLabel
    },
    evidenceCoverage: {
      recordsWithEvidence: withEvidence.length,
      approvedAndMockWithEvidence: withEvidence.filter(
        q => q.status === 'ready' && q.reviewStatus === 'approved' && q.mockEligible
      ).length,
      approvedAndMock: approvedAndMock.length
    },
    objectiveCoverage: {
      recordsWithObjective: withObjective.length,
      publishedWithObjective: withObjective.filter(q => q.status === 'ready').length,
      published: published.length
    },
    sectionCoverage: {
      // A published record is unmapped when it has no section OR its section
      // has no approved mapping in data/objectives/cca-f-section-map.json.
      unmappedSectionCount: publishedWithoutSection + publishedWithUnmappedSection,
      publishedWithoutSection,
      publishedWithUnmappedSection,
      approvedMappings: mappedSections.size
    },
    needsRewrite: questions.filter(q => q.reviewStatus === 'needs-rewrite').length,
    practicePoolFlaggedIds: practicePoolFlagged,
    supersededCount: questions.filter(q => Object.hasOwn(q, 'supersededBy') && q.supersededBy).length,
    multiResponseCount: questions.filter(
      q => q.questionType === 'multiple_response' || Object.hasOwn(q, 'responseCount')
    ).length,
    whyLabelDefects: {
      total: whyLabel.length,
      published: whyLabel.filter(row => row.status === 'ready').length,
      quarantined: whyLabel.filter(row => row.status === 'quarantined').length,
      ids: whyLabel.map(row => row.id)
    }
  };
}

/** Flat metric name -> number. Budget keys address these names. */
export function metricValues(report) {
  return {
    letterLabelDefects_total: report.letterLabelDefects.total,
    letterLabelDefects_published: report.letterLabelDefects.published,
    letterLabelDefects_mockEligible: report.letterLabelDefects.mockEligible,
    recordsWithEvidence: report.evidenceCoverage.recordsWithEvidence,
    approvedAndMockWithoutEvidence:
      report.evidenceCoverage.approvedAndMock - report.evidenceCoverage.approvedAndMockWithEvidence,
    recordsWithObjective: report.objectiveCoverage.recordsWithObjective,
    publishedWithObjective: report.objectiveCoverage.publishedWithObjective,
    unmappedSectionCount: report.sectionCoverage.unmappedSectionCount,
    publishedWithoutSection: report.sectionCoverage.publishedWithoutSection,
    publishedWithUnmappedSection: report.sectionCoverage.publishedWithUnmappedSection,
    needsRewriteCount: report.needsRewrite,
    practicePoolFlaggedCount: report.practicePoolFlaggedIds.length,
    supersededCount: report.supersededCount,
    multiResponseCount: report.multiResponseCount,
    whyLabelDefects_total: report.whyLabelDefects.total,
    whyLabelDefects_published: report.whyLabelDefects.published,
    quarantinedCount: report.counts.quarantined
  };
}

export function checkBudget(values, budget) {
  const rows = [];
  const unknown = [];
  for (const [name, ceiling] of Object.entries(budget.budgets || {})) {
    if (!Object.hasOwn(values, name)) {
      unknown.push(name);
      continue;
    }
    const current = values[name];
    if (typeof ceiling !== 'number' || !Number.isFinite(ceiling)) {
      unknown.push(`${name} (budget is not a finite number)`);
      continue;
    }
    rows.push({ metric: name, current, budget: ceiling, result: current > ceiling ? 'OVER' : 'OK' });
  }
  return {
    file: budget.file,
    rows,
    unknown,
    violations: rows.filter(row => row.result === 'OVER').map(row => row.metric)
  };
}

function printHuman(report, values, budgetResult) {
  console.log('=== CCA-F PHASE 1 TRACK B — READ-ONLY WARNING BUDGET AUDIT ===');
  console.log(`Bank: ${report.bank}`);
  console.log('');
  console.log('Metric                            Current');
  for (const [name, value] of Object.entries(values)) {
    console.log(`${name.padEnd(34)} ${String(value)}`);
  }
  console.log('');
  console.log(`letter-label IDs (${report.letterLabelDefects.total}):`);
  console.log(report.letterLabelDefects.ids.join(', ') || '(none)');
  console.log(`practice-pool flagged IDs (${report.practicePoolFlaggedIds.length}):`);
  console.log(report.practicePoolFlaggedIds.join(', ') || '(none)');
  console.log(`Why-X defect IDs (${report.whyLabelDefects.total}):`);
  console.log(report.whyLabelDefects.ids.join(', ') || '(none)');
  if (budgetResult) {
    console.log('');
    console.log(`=== BUDGET (${budgetResult.file}) ===`);
    console.log('Metric                            Current  Budget   Result');
    for (const row of budgetResult.rows) {
      console.log(`${row.metric.padEnd(34)} ${String(row.current).padEnd(8)} ${String(row.budget).padEnd(8)} ${row.result}`);
    }
    for (const name of budgetResult.unknown) console.error(`Unknown/invalid budget entry: ${name}`);
    console.log(`${budgetResult.violations.length} metric(s) over budget.`);
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const questions = readJson(questionsFile);
  const sectionMap = fs.existsSync(sectionMapFile) ? readJson(sectionMapFile) : null;
  const report = measure(questions, sectionMap);
  const values = metricValues(report);

  let budgetResult = null;
  if (args.budget) {
    if (!fs.existsSync(args.budgetFile)) {
      console.error(`Budget file not found: ${args.budgetFile}`);
      process.exit(2);
    }
    const budget = readJson(args.budgetFile);
    budgetResult = checkBudget(values, budget);
    budgetResult.file = args.budgetFile.replace(`${rootDir}/`, '');
  }

  if (args.json) {
    console.log(JSON.stringify({ ...report, metrics: values, budget: budgetResult }, null, 2));
  } else {
    printHuman(report, values, budgetResult);
  }

  if (budgetResult && (budgetResult.violations.length || budgetResult.unknown.length)) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
