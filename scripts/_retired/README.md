# Retired question-bank writers

These scripts are kept for history only. They are not imported, invoked by CI, or
covered by the live-writer allowlist in `scripts/check-bank-writers.mjs`; do not
run them against a tracked bank. New write paths must go through
`scripts/lib/write-question-bank.mjs` (validation → published static mirror →
browser artifacts → atomic temp+rename).

## publish-all-questions.mjs

Force-set `status: 'ready'`, `reviewStatus: 'approved'`, and `mockEligible: true`
on roughly 202 records that were not approved, then rewrote the source bank,
`data/exams.toml`, and `content/exams/cca-f/_index.md`. It had no validator call,
no dry-run mode, and no guard against publishing quarantined or flagged records,
so a single run silently defeated the review and quarantine gates. Retirement
replaces it with per-record review decisions written through the validated
wrapper (`writeQuestionBank`) and the single-sourced count/template work tracked
in plan row 0.6; bulk publication is never automatic.

## generate-exam-deficit-questions.mjs

A one-shot generator that merged 36 hard-coded "deficit" items with the bank and
mirrored the entire result into `static/data/questions/cca-f/questions.json`.
On re-run it filtered out every record whose ID started with `cca-f-deficit-`,
so 25 deficit records it did not know about were silently dropped; it also
forced `approved`/`mockEligible` without validation and wrote the full bank into
the published subset mirror. It is replaced by a future validated importer that
preserves unknown records and routes writes through `writeQuestionBank`, with
`scripts/sync-static-copy.mjs` for idempotent mirror regeneration.

## apply-cca-f-review.mjs

Applied the legacy `reviewFlags` ID list by quarantining each flagged record and
rewriting the static mirror. After the flag-to-record migration (commit
`68e4282`) the script throws immediately because 24 flag IDs no longer exist in
the bank, and its hard-coded decisions would overwrite record-local
`qualityReview` data if they did resolve. Quarantine is now a data decision made
by the sole bank writer and checked by `validateQuestionBank`/`npm run
validate`; any future bulk migration must be a validated importer using
`writeQuestionBank`, not this ID-list rewriter.
