---
title: "HashiCorp Certified: Terraform Associate (004)"
description: "Exam guide, study materials, practice questions, and mock tests for HashiCorp Certified Terraform Associate (004) - TA-004."
layout: "single"
---

<p class="lead" style="font-size: 1.05rem; line-height: 1.6; margin-bottom: 1.5rem; color: var(--fg);">
  <strong>HashiCorp Certified: Terraform Associate (004) (exam code TA-004)</strong> is a foundational infrastructure-as-code certification testing Terraform v1.12, active as the successor to the retired 003 exam. Proctored online through Certiverse, TA-004 includes approximately 57 multiple-choice, multiple-answer, and true/false questions in a 60-minute window (~75 minutes seat time), costs $70.50 USD, and uses an all-or-nothing scoring policy on multi-select items with an approximate 70% passing threshold. This independent library provides 113 scenario-based practice questions with distractor rationales, 8 domain overviews, and a timed mock simulator aligned with <a href="https://developer.hashicorp.com/certifications/infrastructure-automation" target="_blank" rel="noopener noreferrer">HashiCorp's official exam portal</a> and <a href="https://developer.hashicorp.com/terraform/docs" target="_blank" rel="noopener noreferrer">Terraform documentation</a>.
</p>

## Exam Specifications

| Specification | Value |
|---|---|
| **Exam code** | TA-004 (Terraform Associate 004) |
| **Questions** | ~57 items (multiple-choice, multiple-answer, true/false) |
| **Testing time** | 60 minutes |
| **Total seat time** | About 75 minutes, including check-in, instructions, and survey |
| **Passing Score** | Scaled passing standard (approx. 70% threshold) |
| **Exam Fee** | $70.50 USD (plus applicable taxes and fees) |
| **Provider** | Certiverse (online proctored) |
| **Tested Version** | Terraform v1.12 (Active in 2026; replaces retired 003) |

---

## Official Exam Domains & Weights

<div class="domains-row" style="display: flex; gap: 0.75rem; flex-wrap: wrap; margin: 1.5rem 0;">
  <div style="flex: 1; min-width: 120px; padding: 0.85rem; border: 2px solid var(--border); background: var(--bg); text-align: center;">
    <div style="font-size: 1.8rem; font-weight: bold; font-family: var(--font-heading); color: var(--accent);">8%</div>
    <div style="font-size: 0.8rem; font-weight: bold; margin-top: 0.25rem;">D1 IaC Concepts</div>
    <div style="font-size: 0.72rem; color: var(--muted); margin-top: 0.25rem;">≈5 Questions</div>
  </div>
  <div style="flex: 1; min-width: 120px; padding: 0.85rem; border: 2px solid var(--border); background: var(--bg); text-align: center;">
    <div style="font-size: 1.8rem; font-weight: bold; font-family: var(--font-heading); color: var(--accent);">12%</div>
    <div style="font-size: 0.8rem; font-weight: bold; margin-top: 0.25rem;">D2 Fundamentals</div>
    <div style="font-size: 0.72rem; color: var(--muted); margin-top: 0.25rem;">≈7 Questions</div>
  </div>
  <div style="flex: 1; min-width: 120px; padding: 0.85rem; border: 2px solid var(--border); background: var(--bg); text-align: center;">
    <div style="font-size: 1.8rem; font-weight: bold; font-family: var(--font-heading); color: var(--accent);">18%</div>
    <div style="font-size: 0.8rem; font-weight: bold; margin-top: 0.25rem;">D3 Core Workflow</div>
    <div style="font-size: 0.72rem; color: var(--muted); margin-top: 0.25rem;">≈10 Questions</div>
  </div>
  <div style="flex: 1; min-width: 120px; padding: 0.85rem; border: 2px solid var(--border); background: var(--bg); text-align: center;">
    <div style="font-size: 1.8rem; font-weight: bold; font-family: var(--font-heading); color: var(--accent);">20%</div>
    <div style="font-size: 0.8rem; font-weight: bold; margin-top: 0.25rem;">D4 Configuration</div>
    <div style="font-size: 0.72rem; color: var(--muted); margin-top: 0.25rem;">≈12 Questions</div>
  </div>
  <div style="flex: 1; min-width: 120px; padding: 0.85rem; border: 2px solid var(--border); background: var(--bg); text-align: center;">
    <div style="font-size: 1.8rem; font-weight: bold; font-family: var(--font-heading); color: var(--accent);">12%</div>
    <div style="font-size: 0.8rem; font-weight: bold; margin-top: 0.25rem;">D5 Modules</div>
    <div style="font-size: 0.72rem; color: var(--muted); margin-top: 0.25rem;">≈7 Questions</div>
  </div>
  <div style="flex: 1; min-width: 120px; padding: 0.85rem; border: 2px solid var(--border); background: var(--bg); text-align: center;">
    <div style="font-size: 1.8rem; font-weight: bold; font-family: var(--font-heading); color: var(--accent);">16%</div>
    <div style="font-size: 0.8rem; font-weight: bold; margin-top: 0.25rem;">D6 State Mgmt</div>
    <div style="font-size: 0.72rem; color: var(--muted); margin-top: 0.25rem;">≈9 Questions</div>
  </div>
  <div style="flex: 1; min-width: 120px; padding: 0.85rem; border: 2px solid var(--border); background: var(--bg); text-align: center;">
    <div style="font-size: 1.8rem; font-weight: bold; font-family: var(--font-heading); color: var(--accent);">6%</div>
    <div style="font-size: 0.8rem; font-weight: bold; margin-top: 0.25rem;">D7 Operations</div>
    <div style="font-size: 0.72rem; color: var(--muted); margin-top: 0.25rem;">≈3 Questions</div>
  </div>
  <div style="flex: 1; min-width: 120px; padding: 0.85rem; border: 2px solid var(--border); background: var(--bg); text-align: center;">
    <div style="font-size: 1.8rem; font-weight: bold; font-family: var(--font-heading); color: var(--accent);">8%</div>
    <div style="font-size: 0.8rem; font-weight: bold; margin-top: 0.25rem;">D8 HCP Cloud</div>
    <div style="font-size: 0.72rem; color: var(--muted); margin-top: 0.25rem;">≈4 Questions</div>
  </div>
  <div style="flex: 1; min-width: 120px; padding: 0.85rem; border: 2px solid var(--accent); background: rgba(0,0,0,0.03); text-align: center;">
    <div style="font-size: 1.8rem; font-weight: bold; font-family: var(--font-heading); color: var(--fg);">100%</div>
    <div style="font-size: 0.8rem; font-weight: bold; margin-top: 0.25rem;">Total Exam</div>
    <div style="font-size: 0.72rem; color: var(--muted); margin-top: 0.25rem;">≈57 Questions</div>
  </div>
</div>

---

## 1. Study Material

<div class="card-grid">
  <a href="/ai-certification-preparation/exams/terraform-associate/study-guides/" class="card">
    <span class="tag" style="background: var(--accent); color: var(--accent-contrast);">UPDATED FOR 004</span>
    <h3>Study Guides & Lessons</h3>
    <p>Comprehensive domain lessons covering providers, execution graphs, remote backends, lifecycle rules, and HCP Terraform project structures.</p>
  </a>

  <a href="/ai-certification-preparation/exams/terraform-associate/domains/" class="card">
    <span class="tag">8 DOMAIN PATHS</span>
    <h3>Explore the Eight Domains</h3>
    <p>Targeted overviews for each of the 8 exam domains, outlining key objectives, essential commands, and what to practice.</p>
  </a>

  <a href="/ai-certification-preparation/exams/terraform-associate/exam-notes/" class="card">
    <span class="tag">NOTES & 004 DELTAS</span>
    <h3>Exam Notes</h3>
    <p>Summary tables, CLI shortcuts, and a dedicated breakdown of 004 additions including custom variable validation and ephemeral values.</p>
  </a>

  <a href="/ai-certification-preparation/exams/terraform-associate/articles/" class="card">
    <span class="tag">ARTICLES & ANALYSIS</span>
    <h3>Technical Articles</h3>
    <p>Architecture reviews, exam evolution from 003 to 004, community experiences, and test-day strategy.</p>
  </a>

  <a href="/ai-certification-preparation/exams/terraform-associate/study-materials/" class="card">
    <span class="tag">DOCS & REFERENCES</span>
    <h3>Official Documents & References</h3>
    <p>Official HashiCorp learning paths, exam objectives, syntax specifications, and study guide references.</p>
  </a>

  <a href="/ai-certification-preparation/exams/terraform-associate/resources/" class="card">
    <span class="tag">RESOURCES & CHEATSHEETS</span>
    <h3>Resources & Anti-Patterns</h3>
    <p>CLI command reference sheet, state management traps, canonical anti-patterns, and scenario playbooks.</p>
  </a>
</div>

---

## 2. Practice Library

<div class="card-grid">
  <a href="/ai-certification-preparation/exams/terraform-associate/sample-questions/" class="card" style="border-left: 6px solid var(--accent);">
    <span class="tag">PRACTICE QUESTIONS</span>
    <h3>Sample Questions (Domain Categorized)</h3>
    <p>Browse exam-style practice questions across all eight domains. Filter by domain and difficulty, then reveal detailed rationales and documentation citations.</p>
  </a>

  <a href="/ai-certification-preparation/exams/terraform-associate/mock-test/" class="card" style="border-left: 6px solid var(--focus-ring);">
    <span class="tag">TIMED PRACTICE</span>
    <h3>Timed Mock Test (57Q / 60M)</h3>
    <p>Simulate the Certiverse exam experience with 57 randomized questions, official domain weightings, and a 60-minute countdown timer.</p>
  </a>
</div>

---

## Frequently Asked Questions

### What changed between Terraform Associate 003 and 004?
Terraform Associate **004 (TA-004)** tests **Terraform v1.12**, updating configuration objectives to cover modern features such as `removed` / `import` blocks, `ephemeral` values, and updated HCP Terraform workflows while keeping the 60-minute, $70.50 USD Certiverse format.

### Does Terraform Associate (004) give partial credit on multi-select questions?
No. HashiCorp uses an **all-or-nothing** scoring policy for multiple-answer questions, meaning every required option must be selected to earn credit.

### Which domains carry the highest weight on TA-004?
**D4 Terraform Configuration (20%)**, **D3 Core Terraform Workflow (18%)**, and **D6 Terraform State Management (16%)** together account for 54% of the exam score.

<p class="muted" style="margin-top: 3rem; padding-top: 1rem; border-top: 1px dashed var(--border); font-size: 0.85rem;">Disclaimer: This is an unofficial, independent preparation handbook. It is not affiliated with or endorsed by HashiCorp.</p>
