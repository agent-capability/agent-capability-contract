# Contributing

ACC is a contract. Changes should prioritize compatibility, clarity, and implementation neutrality.

Normative field or behavior proposals should follow the public process in [proposals/README.md](proposals/README.md) and begin from [proposals/TEMPLATE.md](proposals/TEMPLATE.md).

## Build and test from source

Use Git, Node.js 20 or later and npm. In a clean clone, select the
revision you intend to test. The example below checks the current branch.
The specification and schema are source files. The JavaScript validator runs
directly, without compilation. See the [design and interface guide](ARCHITECTURE.md)
for how these pieces fit together.

```sh
git clone https://github.com/agent-capability/agent-capability-contract.git
cd agent-capability-contract
git rev-parse HEAD
npm ci
npm audit --audit-level=low
npm run check
npm run validate:example
npm pack --dry-run
```

Expect the repository checks, conformance vectors and Node tests to pass,
and the example to print `PASS`. The dry run lists the authoring package
contents. Use `npm pack` to produce the actual local tarball. The full
specification and reference corpus live in the repository.

## Reviewing a change

Link the proposal or issue when applicable. Describe the compatibility
impact, tests run and any untested behavior. Maintainers review the change
against the criteria below and the [governance process](GOVERNANCE.md).
The [Check workflow](.github/workflows/check.yml) runs the locked install,
audit, `npm run check` and `npm run interop:check` on pushes and pull requests.
The [cross-language check](conformance/interop/README.md) also needs Python 3.9+
as `python3`. The installed CLI and Node tests do not require Python.
The `check` job is required on `main`. Branch protection currently permits a merge without
an independent approving review.

Add a regression test for a validator or checker correction. When a change
affects portable behavior, update the relevant [vectors](conformance/v1/README.md)
and verify the expected results against the specification and binding.
Keep the regression case when fixing the implementation. Use the
[release checklist](docs/security/RELEASE_CHECKLIST.md) before publication.

## What Belongs In ACC

Good candidates:

- portable governance fields;
- behavior that can be implemented by multiple runtimes;
- behavior that can be tested by a conformance checklist;
- clarifications that make implementations more consistent;
- examples that teach safe integration patterns.

Poor candidates:

- implementation-specific table names, console UI fields, or deployment assumptions;
- business-specific approval workflows;
- provider-specific model behavior;
- fields that duplicate binding-native request or response schemas;
- fields that silently change security behavior without testable semantics.

## Change Process

For wording and examples:

1. Update the relevant markdown file.
2. Keep terminology consistent with `SPEC.md`.
3. Add or adjust an example if the change affects implementers.

For schema or normative behavior:

1. Submit a proposal that explains the portable problem and why existing fields cannot solve it.
2. Complete layer-boundary, compatibility, security, and implementation-evidence review.
3. After acceptance, update `SPEC.md`.
4. Update `schemas/acc.v1.schema.json` if the field is machine-readable.
5. Add conformance notes.
6. Add an example.
7. Add a `CHANGELOG.md` entry.
8. Add machine-readable conformance vectors for portable parser or runtime behavior.

Submitting a proposal does not place it on the roadmap. Proposal authors may provide a self-assessment, but status is recorded through public governance review with rationale.

## Automation-assisted Contributions

Automation-assisted pull requests are welcome when an accountable human submitter reviews the complete change, explains its purpose, provides relevant validation, and follows the same contribution and security requirements as other contributions. Automation does not replace normative review or create an exception to ACC governance.

## Neutrality Review

Every contract, guidance, example, conformance, and registry change should answer:

1. Does this text work for an implementation with a different language, owner, architecture, storage model, and deployment topology?
2. Is every product-specific concept clearly labeled as an example rather than ACC behavior?
3. Are normative requirements separated from recommendations and optional platform features?
4. Can the behavior be tested without depending on one implementation's private state or UI?
5. Does the change preserve the boundary between ACC reach and business-system authority?
6. Would the same registry and contribution criteria apply to an unrelated implementation?

A proposal that fails this review belongs in implementation documentation, not ACC core.

## Compatibility Rule

ACC v1 should remain backward-compatible.

Do not change the meaning of an existing field in a patch or minor release. Add optional fields instead.

An optional field is not safely backward-compatible merely because an older parser ignores it. If the field affects exposure, approval, authority boundaries, or redaction, the proposal must show that ignoring it is fail-safe or provide a conservative fallback understood by older ACC v1 runtimes. Otherwise propose a new major compatibility family.

## Language

Use "agent" for the actor that may call a business capability.

Use "model" only when specifically discussing model selection, model output, or model-readable guidance.

Use implementation names only when discussing a concrete implementation, not when defining ACC itself.

## Security incident coordination

For reliable evidence of active exploitation, or a compromise of the project's
own build, release, or repository infrastructure, notify the repository
maintainer through the private reporting channel in [SECURITY.md](SECURITY.md).
Keep exploit details, credentials, and affected deployments out of public issues.

Maintainers should preserve sanitized evidence, assess affected revisions and
release integrity, and coordinate mitigation with relevant service providers
and affected downstream maintainers where appropriate. Preparing a fix or
mitigation should not wait for a decision about external notification.

This independent project has no designated external steward to receive automatic
escalations. Do not assume another foundation handles its incidents. If a
stewardship arrangement is established, document the actual contact, scope, and
escalation procedure in the security policy and governance documents. Ordinary
vulnerability reports continue through the existing private triage and disclosure
process. These are coordination instructions, not evidence of an exercised
incident-response program.
