import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { BLOCKING_CODES, STUDY_ONLY_CODES, checkFlagMigration, validateQuestionBank } from './question-validation.mjs';
import { publishedQuestionsForExam, mockQuestionsForExam } from './browser-question-pool.mjs';

const bank = JSON.parse(fs.readFileSync(new URL('../data/questions/cca-f/questions.json', import.meta.url), 'utf8'));
const byId = new Map(bank.map(question => [question.id, question]));
const sample = bank[0];

test('schema validation accepts a published question and rejects missing required fields', () => {
  assert.deepEqual(validateQuestionBank([sample], 'cca-f'), []);
  const incomplete = { ...sample };
  delete incomplete.mockEligible;
  assert.match(validateQuestionBank([incomplete], 'cca-f').join('\n'), /mockEligible: required field missing/);
});

test('question validation rejects duplicate IDs, invalid answers and parser metadata', () => {
  const badAnswer = { ...sample, correct: 'Z' };
  assert.match(validateQuestionBank([badAnswer], 'cca-f').join('\n'), /correct answer/);
  assert.match(validateQuestionBank([sample, sample], 'cca-f').join('\n'), /duplicate ID/);
  const leaked = { ...sample, prompt: '133 · D4 Prompt Engineering · [intermediate] ' + sample.prompt };
  assert.match(validateQuestionBank([leaked], 'cca-f').join('\n'), /parser metadata/);
});

test('published question gate rejects known exclusions, duplicate prompts and placeholder choices', () => {
  const excluded = { ...sample, id: 'cca-f-prep-089', qualityReview: { code: 'exam-scope-or-key' } };
  assert.match(validateQuestionBank([excluded], 'cca-f').join('\n'), /flagged question must not be published/);
  const duplicate = { ...sample, id: 'another-question' };
  assert.match(validateQuestionBank([sample, duplicate], 'cca-f').join('\n'), /duplicate active prompt/);
  const placeholder = { ...sample, id: 'placeholder', options: sample.options.map(option => ({ ...option, text: `* ${option.id}` })) };
  assert.match(validateQuestionBank([placeholder], 'cca-f').join('\n'), /letter placeholder/);
});

test('published question gate rejects import markers and explanations naming a different key', () => {
  const marked = { ...sample, options: sample.options.map((option, index) => ({ ...option, text: option.text + (index === 0 ? ' ****' : '') })) };
  assert.match(validateQuestionBank([marked], 'cca-f').join('\n'), /import marker/);
  const otherAnswer = ['A', 'B', 'C', 'D'].find(id => id !== sample.correct);
  const mislabeled = { ...sample, explanation: `**Why ${otherAnswer}: A rationale for the wrong option.` };
  assert.match(validateQuestionBank([mislabeled], 'cca-f').join('\n'), /explanation names/);
});

test('mock pool excludes published but ineligible questions', () => {
  const ready = { ...sample, id: 'ready-eligible', status: 'ready', mockEligible: true };
  const ineligible = { ...sample, id: 'ready-ineligible', status: 'ready', mockEligible: false };
  const pending = { ...sample, id: 'pending-eligible', status: 'pending-review', mockEligible: true };
  assert.deepEqual(publishedQuestionsForExam([ready, ineligible, pending], 'cca-f').map(q => q.id), ['ready-eligible', 'ready-ineligible']);
  assert.deepEqual(mockQuestionsForExam([ready, ineligible, pending], 'cca-f').map(q => q.id), ['ready-eligible']);
  assert.deepEqual(mockQuestionsForExam([ready], 'terraform-associate'), []);
});

test('short context-free items stay out of timed mocks until rewritten', () => {
  const brief = { ...sample, id: 'brief-study-item', prompt: 'What is a tool?', scenario: undefined, mockEligible: true };
  assert.match(validateQuestionBank([brief], 'cca-f').join('\n'), /short stem without a scenario/);
  const studyOnly = { ...brief, mockEligible: false };
  assert.deepEqual(validateQuestionBank([studyOnly], 'cca-f'), []);
  const contextual = { ...brief, scenario: 'A support agent must pick a tool for an order lookup.' };
  assert.deepEqual(validateQuestionBank([contextual], 'cca-f'), []);
});

test('an active record with a blocking quality-review code fails validation', () => {
  for (const code of BLOCKING_CODES) {
    const active = { ...sample, id: `blocking-${code}`, qualityReview: { code, reason: 'Probe' } };
    assert.match(
      validateQuestionBank([active], 'cca-f').join('\n'),
      new RegExp(`flagged question must not be published \\(${code}\\)`)
    );
    const quarantined = { ...active, status: 'quarantined', reviewStatus: 'quarantined', mockEligible: false };
    assert.deepEqual(validateQuestionBank([quarantined], 'cca-f'), []);
  }
});

test('study-only codes such as recall-only cannot be mock eligible', () => {
  for (const code of STUDY_ONLY_CODES) {
    const studyOnly = { ...sample, id: `study-${code}`, qualityReview: { code } };
    assert.match(
      validateQuestionBank([studyOnly], 'cca-f').join('\n'),
      new RegExp(`study-only question \\(${code}\\) cannot be mock eligible`)
    );
    assert.deepEqual(validateQuestionBank([{ ...studyOnly, mockEligible: false }], 'cca-f'), []);
  }
});

test('mock eligibility requires an approved review status', () => {
  const needsRewrite = { ...sample, id: 'needs-rewrite-probe', reviewStatus: 'needs-rewrite' };
  assert.match(
    validateQuestionBank([needsRewrite], 'cca-f').join('\n'),
    /mock-eligible question must have approved review status/
  );
  assert.deepEqual(validateQuestionBank([{ ...needsRewrite, reviewStatus: 'approved' }], 'cca-f'), []);
});

test('legacy ID-list migration assertion fails when a flagged record code is altered', () => {
  const original = byId.get('cca-f-prep-089');
  const altered = { ...original, qualityReview: { ...original.qualityReview, code: 'duplicate' } };
  assert.match(validateQuestionBank([altered], 'cca-f').join('\n'), /migration assertion/);
  assert.equal(checkFlagMigration([altered]).unexplained, 1);
});

test('legacy flag lists migrate cleanly into record data', () => {
  const summary = checkFlagMigration(bank, true);
  assert.equal(summary.checked, 99);
  assert.equal(summary.resolvable, 75);
  assert.equal(summary.phantom, 24);
  assert.equal(summary.mismatches, 2);
  assert.equal(summary.unexplained, 0);
});

const reviewer = {
  url: 'file:static/assets/cca-f/pdfs/claude-architect-foundations-study-guide.pdf#task-1.1',
  task: '1.1',
  reviewedOn: '2026-11-28',
  reviewedBy: 'reviewer-1:test',
  verdict: 'supports-key'
};
const validEvidence = {
  task: '1.1',
  decision: 'confirmed',
  reviewers: [reviewer, { ...reviewer, reviewedBy: 'reviewer-2:test', verdict: 'revise-wording' }]
};

test('questionType must be one of the declared enum values', () => {
  assert.deepEqual(validateQuestionBank([{ ...sample, questionType: 'single_choice' }], 'cca-f'), []);
  assert.match(
    validateQuestionBank([{ ...sample, questionType: 'radio' }], 'cca-f').join('\n'),
    /questionType must be one of/
  );
});

test('responseCount requires multiple_response and an exact correct-answer count', () => {
  const missingType = { ...sample, responseCount: 2 };
  assert.match(validateQuestionBank([missingType], 'cca-f').join('\n'), /responseCount requires questionType multiple_response/);

  const wrongLength = { ...sample, questionType: 'multiple_response', correct: ['A', 'B'], responseCount: 3 };
  assert.match(validateQuestionBank([wrongLength], 'cca-f').join('\n'), /responseCount 3 must equal the number of correct options/);

  const outOfRange = { ...sample, questionType: 'multiple_response', correct: ['A', 'B'], responseCount: 5 };
  assert.match(validateQuestionBank([outOfRange], 'cca-f').join('\n'), /\.responseCount: above maximum/);

  const validMulti = {
    ...sample,
    id: 'multi-probe',
    exam: 'terraform-associate',
    questionType: 'multiple_response',
    correct: ['A', 'B'],
    responseCount: 2
  };
  assert.deepEqual(validateQuestionBank([validMulti], 'terraform-associate'), []);
});

test('objective must be a task code and unknown codes only warn', () => {
  assert.deepEqual(validateQuestionBank([{ ...sample, objective: '1.1' }], 'cca-f'), []);
  assert.deepEqual(validateQuestionBank([{ ...sample, objective: '1.7' }], 'cca-f'), []);
  for (const badCode of ['1.8', '6.1']) {
    assert.match(
      validateQuestionBank([{ ...sample, objective: badCode }], 'cca-f').join('\n'),
      /objective must be a task code from 1.1 through 1.7/
    );
  }

  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    assert.deepEqual(validateQuestionBank([{ ...sample, objective: '2.6' }], 'cca-f'), []);
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(warnings.some(warning => /not in data\/objectives\/cca-f\.json/.test(warning)), true);
});

test('evidence must have two distinct reviewers and a shape-compatible decision', () => {
  assert.deepEqual(validateQuestionBank([{ ...sample, evidence: validEvidence }], 'cca-f'), []);

  const task17 = { ...validEvidence, task: '1.7', reviewers: validEvidence.reviewers.map(item => ({ ...item, task: '1.7' })) };
  assert.deepEqual(validateQuestionBank([{ ...sample, evidence: task17 }], 'cca-f'), []);
  assert.match(
    validateQuestionBank([{ ...sample, evidence: { ...validEvidence, task: '1.8' } }], 'cca-f').join('\n'),
    /evidence\.task: invalid format/
  );
  assert.match(
    validateQuestionBank([{ ...sample, evidence: { ...validEvidence, reviewers: validEvidence.reviewers.map(item => ({ ...item, task: '1.8' })) } }], 'cca-f').join('\n'),
    /evidence\.reviewers\[0\]\.task: invalid format/
  );

  const oneReviewer = { ...sample, evidence: { ...validEvidence, reviewers: [reviewer] } };
  assert.match(validateQuestionBank([oneReviewer], 'cca-f').join('\n'), /evidence\.reviewers: too few items/);

  const noUrl = { ...reviewer };
  delete noUrl.url;
  const missingUrl = { ...validEvidence, reviewers: [noUrl, validEvidence.reviewers[1]] };
  assert.match(validateQuestionBank([{ ...sample, evidence: missingUrl }], 'cca-f').join('\n'), /evidence\.reviewers\[0\]\.url: required field missing/);

  const duplicateReviewers = { ...sample, evidence: { ...validEvidence, reviewers: [reviewer, { ...reviewer }] } };
  assert.match(validateQuestionBank([duplicateReviewers], 'cca-f').join('\n'), /evidence requires two distinct reviewers/);

  const unresolved = { ...sample, evidence: { ...validEvidence, disagreement: 'R2 rejects the key', decision: 'confirmed' } };
  assert.match(validateQuestionBank([unresolved], 'cca-f').join('\n'), /evidence with a disagreement requires decision quarantined/);
});
