---
title: "Editorial Policy & Verification Standards"
description: "How practice questions, study guides, and free certification directory listings are authored, validated, and corrected."
layout: "single"
---

Every practice question, study guide, and directory listing in **Certification Prep — Practice Library** follows documented quality, accuracy, and anti-dump standards.

## 1. Anti-Dump & Original Practice Standard

We do not host or reproduce proprietary exam dumps. Practice questions are scenario-based educational items mapped to publicly documented exam blueprints and official vendor documentation.

Every active question follows a structured **four-part rationale format**:
1. **Key Concept:** The architectural or operational principle tested.
2. **Distractor Analysis:** Explicit explanation of why each incorrect choice fails under the scenario constraints.
3. **Deep Dive:** Practical CLI, configuration, or SDK context grounded in official docs.
4. **Reference:** Direct links to primary vendor documentation.

## 2. Automated Quality & Release Gates

Before any question enters a published browser bank or timed mock simulator, it must pass automated schema, duplicate-detection, quality-review, and drift gates (`npm run validate`, `npm test`, and `npm run check:drift`). Questions that fail domain-scope or clarity audits are quarantined until rewritten and re-verified.

## 3. Certifications Directory Verification

Entries in the [Certifications Directory](/ai-certification-preparation/certifications/) are verified against official vendor portals (`data/brand_verification_sources.toml`) for pricing (`FREE` vs. paid proctored fees), delivery format, expiration, and badge provider (Credly, LinkedIn, or vendor academy portals).

## 4. Reporting Corrections

If you spot an outdated exam specification, broken external link, or ambiguous question rationale, please open an issue in the [GitHub Repository](https://github.com/imashishchawla/ai-certification-preparation/issues) or reach out via [LinkedIn](https://www.linkedin.com/in/imashishchawla/).
