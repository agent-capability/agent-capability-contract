# Security Policy

## Supported Versions

Security-related corrections are maintained for the latest public ACC v1 release
and the current `main` branch. Older snapshots, forks, and independent
implementations may require their own fixes.

See [support and reporting channels](SUPPORT.md) and
[how to verify a release](docs/security/VERIFY_RELEASE.md).

## Reporting A Vulnerability

Do not open a public issue when a report includes an exploit, undisclosed
security impact, credentials, private deployment details, or sensitive evidence.

Use this repository's private
[vulnerability reporting](https://github.com/agent-capability/agent-capability-contract/security/advisories/new)
channel instead.

Include, when applicable:

- the affected specification version, commit, schema, vector, or reference tool;
- a minimal reproduction or counterexample;
- the security invariant that may be violated;
- the likely impact on conforming parsers, generators, runtimes, or policy tools;
- sanitized logs or artifacts with all secrets and business data removed.

We aim to acknowledge a complete report within 3 business days. This project
does not currently operate a paid bug bounty program.

## ACC Security Scope

Reports appropriate for this repository include:

- normative ambiguity that can cause independent conforming implementations to
  make materially different security decisions;
- a schema or reference-validator bypass that accepts a declaration forbidden by
  the normative specification;
- unsafe behavior in repository-maintained conformance scripts or reference
  tooling;
- integrity or supply-chain issues in artifacts published by this repository.

Vulnerabilities in a specific ACC implementation belong to that implementation's
security channel unless the root cause is a portable ACC semantic defect.
Business authorization, tenant isolation, identity resolution, approval
workflows, and deployment policy remain responsibilities of their owning
systems, as described in the ACC design boundaries.

Ordinary hardening ideas, non-sensitive specification questions, and proposal
discussions may use public Issues or the proposal process.

## Disclosure And Credit

After a report is triaged, maintainers will coordinate a correction and public
disclosure when one is required. Normative changes still follow ACC governance
and compatibility rules. Reporter credit is preserved unless anonymity is
requested.

## Release security review

These rules apply from the next ACC release after v1.0.6. The release
maintainer records the candidate commit, checks and decisions in the
[release checklist](docs/security/RELEASE_CHECKLIST.md). The rules cover
the repository and its published reference tooling. Independent implementations
run their own release reviews.

### Dependency and license review

Maintainers must resolve violations of the following software composition
analysis (SCA) thresholds before release. They must fix high and critical
dependency vulnerabilities confirmed to affect the candidate. They must
remove or replace dependencies with incompatible licenses.

Inspect the locked dependency paths and the license terms of the versions
distributed. Prioritize confirmed impact and severity. After an update,
repeat the audit and affected tests. The required `check` job runs
`npm audit --audit-level=low` on pushes and pull requests. Its stricter
failure threshold still applies. License compatibility requires separate
review.

### Static application security testing (SAST)

Maintainers must fix confirmed high-severity and critical SAST findings
before release. For each report, identify the affected file and revision,
assess reachability and impact, and verify the fix against the candidate.
Record the scope and limits of the analysis. This policy applies to reported
findings. The current CI workflow has no required SAST job.

### Recording decisions

For a false positive or a finding assessed as **not affected**, keep the
finding ID, affected version or code location, reasoning, supporting test
or source reference, reviewer and date. Revisit the decision when its
assumptions change. A disposition cannot override a failing required check.
Keep sensitive evidence private and publish only a sanitized summary.

## Credentials

Use the platform's secret manager for automation credentials and restrict
access to the job that needs them. Keep live credentials out of declarations,
examples, test fixtures and logs. If a credential is exposed, revoke or
rotate it promptly, review its use and report the incident privately.
GitHub secret scanning and push protection help catch accidental disclosures.

## Project stewardship and security coordination

Agent Capability Contract (ACC) is independently maintained. It is not hosted by a foundation
and has no designated external open-source steward or external CRA stewardship
arrangement. The repository maintainer identified in [GOVERNANCE.md](GOVERNANCE.md)
is responsible for security triage and coordination through the private
vulnerability reporting channel above.

The project permits commercial use. This statement does not assert that all
possible downstream uses are outside the EU Cyber Resilience Act (CRA), and does
not claim legal compliance, certification, or participation in another
organization's stewardship framework. Downstream products and deployments must
assess their own roles and obligations.

For reliable evidence of active exploitation or a compromise of project
infrastructure, use the same private reporting channel and identify the incident
and urgency. Maintainers should follow the coordination steps in
[CONTRIBUTING.md](CONTRIBUTING.md). The project has no separately staffed emergency
hotline or guaranteed incident-response time.
