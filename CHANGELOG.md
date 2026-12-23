# Changelog

## 1.0.7 - 2026-12-23

[Detailed release notes](RELEASE_NOTES_v1.0.7.md)

- Added local `acc explain`, `acc diff` and `acc simulate` alongside
  `acc-validate`. Both executable names point to the same entry point. No
  network calls, live policy lookups or business dispatch are involved.
- Aligned the declaration schema with existing §4.6 requirements for
  comparison values, numeric thresholds, nonempty path segments and array
  membership. The validator also rejects non-JSON comparison operands. Standalone
  Schema users may now see invalid declarations that the CLI already rejected.
  Fixed final reference resolution for `exists`.
- Warn on probable ACC field misspellings. Unknown fields remain ignored.
  Strict jobs now fail on these warnings. Check the reported paths and
  correct the source rather than relying on an inferred replacement.
- Fixed order-dependent evaluation of partial inputs in the reference tools.
  The [draft](proposals/approval-partial-inputs.md) and separate
  [authoring cases](conformance/authoring/README.md) document `indeterminate`.
  The 48 released vectors, format 1 decision labels and `version: 1` remain
  unchanged. Only the corpus release marker advances to 1.0.7.
- Added an opt-in [effect preview](proposals/effect-preview.md) for
  `explain` and `diff`, with [examples](examples/effects/README.md) covering
  sensitive reads, batch delivery, exports and financial settlement. The
  annotation has no effect on validation, simulation or ACC v1 policy.
- Added a repository-only [Python policy component and comparison](conformance/interop/README.md).
  CI compares both implementations with fixed expected outcomes. The npm
  package continues to run with Node.js alone.

## 1.0.6 - 2026-11-04

[Detailed release notes](RELEASE_NOTES_v1.0.6.md)

- Corrected the reference conformance oracle so an explicit
  `execution.readonly: false` takes precedence over the OpenAPI `GET` fallback
  when `risk.level` is omitted. The effective risk is `medium`, as already
  required by the OpenAPI binding.
- Expanded the reference corpus from 26 to 48 vectors, covering the 24
  combinations of GET/POST, omitted/false/true readonly declarations, and
  omitted/low/medium/high explicit risk. Added checker regression tests.
- No normative rule, declaration schema, corpus format, or authoring CLI
  behavior changed. This correction does not establish a production-runtime
  vulnerability or confer certification on implementations passing the corpus.
- Updated the repository lockfile's transitive `fast-uri` dependency from
  3.1.8 to 3.1.9 to satisfy the existing dependency-audit gate. Direct dependency
  ranges and the authoring CLI source remain unchanged.

## 1.0.5 - 2026-08-04

[Detailed release notes](RELEASE_NOTES_v1.0.5.md)

- Clarified that `approval.when` evaluates one invocation and cannot enforce
  aggregate, rolling-window, cross-invocation, or sequence constraints.
- Defined portable `in`, `contains`, and `exists` runtime semantics, including
  strict JSON equality and explicit-null behavior.
- Expanded the ACC v1 conformance corpus from 18 to 26 vectors with focused
  operator coverage.
- Added continuous integration for repository, conformance, and test checks.
- Added no ACC Core field and required no declaration migration.

## 1.0.4 - 2026-07-28

[Detailed release notes](RELEASE_NOTES_v1.0.4.md)

- Added the non-normative `acc-validate` OpenAPI authoring CLI with human and
  JSON diagnostics, stable exit codes, local-file `$ref` resolution, ACC v1
  schema checks, and typed `approval.when` input validation.
- Added English and Chinese five-minute authoring guides.
- Added a multi-operation order-service example covering readonly access,
  write operations, conditional approval, audit sensitivity, and explicit
  disabled exposure.
- Added package-install smoke coverage and focused validator/CLI tests.
- No ACC Core field, OpenAPI Binding requirement, declaration compatibility, or
  conformance profile changed.

## 1.0.3 - 2026-07-20

[Detailed release notes](RELEASE_NOTES_v1.0.3.md)

- Defined a common Core/Binding interface covering carrier placement, validated capability artifacts, native input mapping, metadata precedence, failure behavior, and binding-specific conformance.
- Moved OpenAPI-specific extraction, parameter resolution, `GET` risk fallback, guidance mapping, and Parser Profile responsibilities into the OpenAPI binding.
- Clarified why detailed effect or business-domain taxonomies remain experimental authoring or binding metadata rather than ACC v1 core fields.
- Clarified why agent-selection guidance remains in the capability contract while native schemas and descriptions remain authoritative.
- Added a Draft Proposal for minimal agent-facing capability deprecation without automatic disabling, redirection, or schema changes.
- No released schema, core field, OpenAPI declaration behavior, or existing conformance outcome changed.

## 1.0.2 - 2026-07-18

[Detailed release notes](RELEASE_NOTES_v1.0.2.md)

- Added a public normative proposal lifecycle and template.
- Clarified that core-field admission checks are necessary but not sufficient.
- Added an implementation-neutral landscape of adjacent transport, identity, runtime-control, policy, workflow, and business-authorization layers.
- Clarified that broader cross-boundary agent-action governance is a research direction, while ACC v1 remains the concrete A2B contract with OpenAPI as its first binding.
- Clarified that `subject.required` applies at the receiving runtime's trust boundary and does not prove subject continuity across multiple hops.
- Clarified that runtime-authored approval assertions and audit records are not automatically independently verifiable evidence.
- Documented identity, delegation, canonicalization, freshness, replay protection, and third-party approval evidence as complementary protocol concerns.
- Refined provenance wording without granting any implementation privileged status in ACC governance or compatibility.
- Added Chinese concept and design-boundary documentation.
- No schema, core field, declaration compatibility, or conformance outcome changed; existing ACC v1 declarations require no migration.

## 1.0.1 - 2026-07-12

[Detailed release notes](RELEASE_NOTES_v1.0.1.md)

- Clarified that `approval.when` uses ANY semantics when unconditional approval is not required.
- Clarified that `approval.required: true` remains unconditional and cannot be reduced by conditional rules.
- Added machine-readable ACC v1 parser and runtime conformance vectors plus a reference oracle.
- Added a design-rationale document covering known A2B concerns that intentionally belong outside ACC core.
- Added a fail-safe compatibility rule for security-relevant optional fields.
- Separated stable specification status from early ecosystem maturity.
- No existing ACC v1 declaration requires migration.

## 1.0.0 - 2026-07-11

[Detailed release notes](RELEASE_NOTES_v1.0.0.md)

- Published the stable ACC v1 specification release while keeping declaration compatibility at `x-agent-capability.version: 1`.
- Clarified typed `approval.when` semantics: condition targets must resolve to declared parameters, comparisons do not coerce JSON types, and incompatible invocation values must be rejected before business execution.
- Added an implementation-neutral implementer's guide with reference lifecycles, approval patterns, security invariants, and conformance mapping.
- Added separate Parser, Generator, Runtime, and Policy Component conformance profiles.
- Added an open implementation registration and self-assessment process without implying certification.
- Strengthened maintainer neutrality invariants so no product implementation defines ACC semantics or receives privileged registry status.
- Reworked the implementation registry around profile claims, public evidence, known limitations, and equal criteria.

## Initial public draft - 2026-07-09

- Introduced ACC v1 as an OpenAPI `x-agent-capability` declaration contract.
- Defined core fields: `version`, `enabled`, `scope`, `risk`, `subject`, `approval`, `audit`, `execution`, and `guidance`.
- Added JSON Schema for ACC v1.
- Added OpenAPI examples for readonly query, approval intent, and subject-required capabilities.
- Added conformance checklist and governance notes.
