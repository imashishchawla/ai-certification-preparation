import fs from 'node:fs';
import path from 'node:path';
import { reviewFlags, documentedPhantomIds, documentedCodeMismatches } from './cca-f-review-flags.mjs';
import { recallOnlyIds, lacksMockContext } from './cca-f-format-review.mjs';

// Codes that make a question unfit for the published pool, read from the
// record itself rather than from an ID list.
export const BLOCKING_CODES = new Set([
  'duplicate',
  'unusable-options',
  'malformed-source',
  'exam-scope-or-key',
  'explanation-key-mismatch',
  'answer-key-conflict',
  'ambiguous-answer-key'
]);

// Useful for study, but never for a timed mock draw.
export const STUDY_ONLY_CODES = new Set(['recall-only', 'short-without-scenario']);

const schemaPath = new URL('../.agent/schemas/question.schema.json', import.meta.url);
const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
const objectivesPath = new URL('../data/objectives/cca-f.json', import.meta.url);
const objectivesCatalog = JSON.parse(fs.readFileSync(objectivesPath, 'utf8'));
const objectiveCodes = new Set(
  objectivesCatalog.domains.flatMap(domain => (domain.objectives || []).map(objective => objective.code))
);
const questionTypes = new Set(schema.properties.questionType.enum);
const objectivePattern = /^[1-5]\.[1-7]$/;
const answerLeak = /✔|✅|\[CORRECT\]|^\s*\(?(?:Correct|Answer|Explanation)\s*[:\)]/i;
const leakedPrefix = /^(?:\s*\d+\s*·\s*D[1-5]\b|\s*\d+\.\d+\s+[^/]+\s*\/[^·]+·\s*\*\*Difficulty:|\s*\(Scenario:\s*[^)]+\)\s*Situation:\*\*)/i;

// The question schema uses this deliberately small JSON Schema vocabulary.
// Keep the validator and schema in step instead of reporting a shape check as schema validation.
export function validateSchema(value, rule = schema, location = '$') {
  const errors = [];
  const actualType = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  const allowedTypes = rule.type ? (Array.isArray(rule.type) ? rule.type : [rule.type]) : null;
  if (allowedTypes && !allowedTypes.some(type => type === 'integer' ? Number.isInteger(value) : actualType === type)) {
    return [`${location}: expected ${rule.type}, found ${actualType}`];
  }
  if (rule.enum && !rule.enum.includes(value)) errors.push(`${location}: value is outside the allowed set`);
  if (typeof value === 'string') {
    if (rule.minLength && value.length < rule.minLength) errors.push(`${location}: too short`);
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) errors.push(`${location}: invalid format`);
  }
  if (typeof value === 'number' && rule.minimum !== undefined && value < rule.minimum) {
    errors.push(`${location}: below minimum`);
  }
  if (typeof value === 'number' && rule.maximum !== undefined && value > rule.maximum) {
    errors.push(`${location}: above maximum`);
  }
  if (Array.isArray(value)) {
    if (rule.minItems && value.length < rule.minItems) errors.push(`${location}: too few items`);
    if (rule.maxItems && value.length > rule.maxItems) errors.push(`${location}: too many items`);
    if (rule.items) value.forEach((item, index) => errors.push(...validateSchema(item, rule.items, `${location}[${index}]`)));
  }
  if (actualType === 'object') {
    for (const key of rule.required || []) {
      if (!Object.hasOwn(value, key)) errors.push(`${location}.${key}: required field missing`);
    }
    for (const [key, child] of Object.entries(rule.properties || {})) {
      if (Object.hasOwn(value, key)) errors.push(...validateSchema(value[key], child, `${location}.${key}`));
    }
  }
  if (rule.oneOf) {
    const matches = rule.oneOf.filter(branch => validateSchema(value, branch, location).length === 0);
    if (matches.length !== 1) errors.push(`${location}: must match exactly one allowed shape`);
  }
  return errors;
}

// The legacy ID lists are kept only as a migration assertion: every decision
// must now also live on the record. `strictMissing` is enabled for whole-file
// validation; partial arrays (unit-test fixtures) are checked only for IDs
// they actually contain.
export function checkFlagMigration(questions, strictMissing = false) {
  const byId = new Map(questions.filter(question => question && typeof question === 'object').map(question => [question.id, question]));
  const result = {
    checked: reviewFlags.size,
    resolvable: 0,
    phantom: 0,
    mismatches: 0,
    unexplained: 0,
    errors: []
  };
  for (const [id, flag] of reviewFlags) {
    const question = byId.get(id);
    if (!question) {
      if (!strictMissing) continue;
      if (documentedPhantomIds.has(id)) result.phantom++;
      else result.errors.push(`migration assertion: ${id} (${flag.code}) missing from bank`);
      continue;
    }
    result.resolvable++;
    const expected = documentedCodeMismatches.get(id) ?? flag.code;
    const actual = question.qualityReview?.code;
    if (actual !== expected) {
      result.errors.push(`migration assertion: ${id} has qualityReview.code ${actual ?? 'missing'} but list says ${flag.code}`);
    } else if (documentedCodeMismatches.has(id)) {
      result.mismatches++;
    }
  }
  for (const id of recallOnlyIds) {
    const question = byId.get(id);
    if (!question) {
      if (strictMissing) result.errors.push(`migration assertion: ${id} missing from bank`);
      continue;
    }
    const actual = question.qualityReview?.code;
    if (actual !== 'recall-only') {
      result.errors.push(`migration assertion: ${id} has qualityReview.code ${actual ?? 'missing'} but list says recall-only`);
    }
  }
  result.unexplained = result.errors.length;
  return result;
}

export function validateQuestionBank(questions, examId, options = {}) {
  if (!Array.isArray(questions)) return ['Question bank must be an array'];
  const errors = [];
  const seen = new Set();
  const seenActivePrompts = new Map();
  questions.forEach((question, index) => {
    const label = `Question ${index + 1} (${question?.id || 'missing ID'})`;
    errors.push(...validateSchema(question).map(message => `${label}: ${message}`));
    if (!question || typeof question !== 'object') return;
    if (question.exam !== examId) errors.push(`${label}: exam does not match ${examId}`);
    if (seen.has(question.id)) errors.push(`${label}: duplicate ID`);
    seen.add(question.id);

    if (Object.hasOwn(question, 'questionType') && !questionTypes.has(question.questionType)) {
      errors.push(`${label}: questionType must be one of ${[...questionTypes].join(', ')}`);
    }
    if (Object.hasOwn(question, 'responseCount')) {
      if (question.questionType !== 'multiple_response') {
        errors.push(`${label}: responseCount requires questionType multiple_response`);
      }
      if (!Array.isArray(question.correct) || question.correct.length !== question.responseCount) {
        errors.push(`${label}: responseCount ${question.responseCount} must equal the number of correct options`);
      }
    }
    if (Object.hasOwn(question, 'objective')) {
      if (!objectivePattern.test(question.objective)) {
        errors.push(`${label}: objective must be a task code from 1.1 through 1.7 (D2-D5 through 5.6)`);
      } else if (!objectiveCodes.has(question.objective)) {
        console.warn(`${label}: objective ${question.objective} is not in data/objectives/cca-f.json`);
      }
    }
    if (Object.hasOwn(question, 'evidence')) {
      errors.push(...validateSchema(question.evidence, schema.properties.evidence, `${label}.evidence`));
      const reviewers = question.evidence?.reviewers;
      if (Array.isArray(reviewers) && new Set(reviewers.map(reviewer => reviewer?.reviewedBy)).size !== reviewers.length) {
        errors.push(`${label}: evidence requires two distinct reviewers`);
      }
      if (question.evidence && typeof question.evidence === 'object' &&
          Object.hasOwn(question.evidence, 'disagreement') && question.evidence.decision !== 'quarantined') {
        errors.push(`${label}: evidence with a disagreement requires decision quarantined`);
      }
    }

    const active = question.status === 'ready' || question.status === 'released';
    if (examId === 'cca-f') {
      const code = question.qualityReview?.code;
      if (active && BLOCKING_CODES.has(code)) {
        errors.push(`${label}: flagged question must not be published (${code})`);
      }
      if (STUDY_ONLY_CODES.has(code) && question.mockEligible === true) {
        errors.push(`${label}: study-only question (${code}) cannot be mock eligible`);
      }
      if (active && lacksMockContext(question) && question.mockEligible === true) {
        errors.push(`${label}: short stem without a scenario cannot be mock eligible`);
      }
    }
    if (question.mockEligible === true && question.reviewStatus !== 'approved') {
      errors.push(`${label}: mock-eligible question must have approved review status`);
    }
    if (question.status === 'quarantined' && question.mockEligible === true) {
      errors.push(`${label}: quarantined question cannot be mock eligible`);
    }
    if (active && typeof question.prompt === 'string') {
      const normalized = question.prompt.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const earlier = seenActivePrompts.get(normalized);
      if (earlier) errors.push(`${label}: duplicate active prompt matches ${earlier}`);
      else if (normalized) seenActivePrompts.set(normalized, question.id);
    }
    if (!Array.isArray(question.options)) return;
    const ids = question.options.map(option => option?.id);
    if (new Set(ids).size !== ids.length) errors.push(`${label}: duplicate option ID`);
    if (examId === 'cca-f' && JSON.stringify(ids) !== JSON.stringify(['A', 'B', 'C', 'D'])) {
      errors.push(`${label}: CCA-F options must be A, B, C, D`);
    }
    const correct = Array.isArray(question.correct) ? question.correct : [question.correct];
    if (!correct.length || new Set(correct).size !== correct.length || correct.some(id => !ids.includes(id))) {
      errors.push(`${label}: correct answer must refer to distinct option IDs`);
    }
    if (examId === 'cca-f' && (Array.isArray(question.correct) || question.questionType === 'multiple_choice')) {
      errors.push(`${label}: CCA-F mock questions must have one correct answer`);
    }
    if (typeof question.prompt === 'string' && (answerLeak.test(question.prompt) || leakedPrefix.test(question.prompt))) {
      errors.push(`${label}: prompt contains answer or parser metadata`);
    }
    if (active && typeof question.explanation === 'string') {
      const namedAnswer = question.explanation.match(/^\*\*Why ([A-D]):/);
      if (namedAnswer && namedAnswer[1] !== question.correct) {
        errors.push(`${label}: explanation names ${namedAnswer[1]} but answer key is ${question.correct}`);
      }
    }
    question.options.forEach((option, optionIndex) => {
      if (typeof option?.text === 'string' && answerLeak.test(option.text)) {
        errors.push(`${label}: option ${optionIndex + 1} contains an answer marker`);
      }
      if (active && typeof option?.text === 'string' && option.text.includes('****')) {
        errors.push(`${label}: option ${optionIndex + 1} contains an import marker`);
      }
      if (active && /^\s*\*?\s*[A-E]\s*$/i.test(option?.text || '')) {
        errors.push(`${label}: option ${optionIndex + 1} is only a letter placeholder`);
      }
    });
  });
  if (examId === 'cca-f') {
    const migration = options.migration || checkFlagMigration(questions, options.strictMigration === true);
    errors.push(...migration.errors);
  }
  return errors;
}

export function validateExamFile(rootDir, examId) {
  const file = path.join(rootDir, 'data/questions', examId, 'questions.json');
  if (!fs.existsSync(file)) return { count: 0, errors: [`Missing question file: ${file}`] };
  try {
    const questions = JSON.parse(fs.readFileSync(file, 'utf8'));
    const migration = examId === 'cca-f' ? checkFlagMigration(questions, true) : null;
    if (migration) {
      console.log(`[cca-f] flag migration assertion: ${migration.checked} flags checked, ${migration.resolvable} resolvable, ${migration.phantom} documented phantom, ${migration.mismatches} documented mismatches, ${migration.unexplained} unexplained; ${recallOnlyIds.length} recall-only IDs checked`);
    }
    return {
      count: Array.isArray(questions) ? questions.length : 0,
      errors: validateQuestionBank(questions, examId, { migration })
    };
  } catch (error) {
    return { count: 0, errors: [`Unable to parse ${file}: ${error.message}`] };
  }
}
