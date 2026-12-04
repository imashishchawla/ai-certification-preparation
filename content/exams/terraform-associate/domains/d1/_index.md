---
title: "D1: Infrastructure as Code (IaC) with Terraform"
description: "Study core IaC principles, declarative paradigms, multi-cloud advantages, and service-agnostic workflows for TA-004."
domain: "D1"
layout: "single"
---

**Domain 1: Infrastructure as Code (IaC) with Terraform** accounts for **8% (approximately 5 questions)** of the HashiCorp Certified: Terraform Associate (004) exam. It tests whether you understand what declarative Infrastructure as Code is, why teams replace imperative provisioning scripts with version-controlled configuration files, and how Terraform stays cloud-agnostic across AWS, Azure, Google Cloud, and SaaS APIs through provider plugins.

## Declarative vs. Imperative Provisioning

| Dimension | Declarative IaC (Terraform) | Imperative Automation (Bash / CLI Scripts) |
|---|---|---|
| **What you write** | Desired end state of resources | Ordered step-by-step commands to run |
| **Idempotency** | Built-in via state comparison (`terraform plan`) | Must be manually coded (`if exists` checks) |
| **Drift detection** | Automatic comparison against tracked state | Requires custom polling or reconciliation logic |
| **Dependency graph** | Implicitly derived from resource references | Manually ordered by script author |

In HCL, you declare the target resource state rather than issuing API calls directly:

```hcl
terraform {
  required_version = ">= 1.12.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

resource "aws_s3_bucket" "artifacts" {
  bucket = "cert-prep-build-artifacts"
}
```

## Key IaC Advantages Tested on TA-004

- **Repeatability & Consistency:** Identical configurations provision identical dev, staging, and production environments without manual console drift.
- **Version Control & Auditability:** Storing `.tf` files in Git provides pull-request code review, commit history, and rollback trails before changes hit live infrastructure.
- **Self-Documenting Architecture:** Resource blocks, variable descriptions, and outputs serve as living documentation of the deployed topology.
- **Multi-Cloud & Service-Agnostic Workflow:** Terraform uses a single `init` → `plan` → `apply` workflow across hundreds of providers rather than forcing teams to learn separate proprietary DSLs (such as CloudFormation or Bicep) for each vendor.

## What to Practice

- Explain why Terraform is **declarative** and distinguish desired-state HCL from imperative scripts.
- Identify why IaC reduces configuration drift and supports reproducible multi-environment deployments.
- Explain how Terraform manages multi-cloud, hybrid cloud, and SaaS resources with one unified workflow via provider plugins.

## Official Documentation References

- [What is Infrastructure as Code with Terraform?](https://developer.hashicorp.com/terraform/intro) — HashiCorp official overview of IaC and Terraform core concepts.
- [Terraform Associate (004) Exam Objectives](https://developer.hashicorp.com/certifications/infrastructure-automation) — Official Domain 1 objective checklist.

---

[Read the study guides](/ai-certification-preparation/exams/terraform-associate/study-guides/) · [Practice D1 questions](/ai-certification-preparation/exams/terraform-associate/sample-questions/?domain=D1) · [All domains](/ai-certification-preparation/exams/terraform-associate/domains/)
