# ACC design and interfaces

ACC defines portable declarations. This repository publishes the contract,
an authoring validator and a reference corpus. The
[design rationale](DESIGN_RATIONALE.md) explains which decisions belong to
the author, runtime and receiving system.

## How a declaration is used

1. An API author describes an operation and places `x-agent-capability` on
   the OpenAPI operation. The [OpenAPI binding](bindings/openapi.md) defines
   extraction, input mapping and defaults.
2. The validator reads the local document and supported local references,
   checks declarations against the [v1 schema](schemas/acc.v1.schema.json)
   and reports diagnostics. A successful check establishes only what the
   validator examined. Use isolated, least-privilege file access for untrusted
   documents because local references can reach outside the input directory.
3. An implementing runtime evaluates exposure, trusted subject, risk,
   approval and audit hints under the [specification](SPEC.md). The receiving
   business system enforces authorization. The validator never makes the
   business call.

## Interface guide

| Consumer | Input and result | Reference |
| --- | --- | --- |
| Declaration author | OpenAPI 3.0.x or 3.1.x YAML or JSON with operation-level ACC v1 declarations | [Example](examples/openapi-order-service.yaml) and [quickstart](QUICKSTART.md) |
| CLI user or CI job | `acc-validate [validate] [--format human\|json] [--strict] <file...>` prints diagnostics. Exit 0 means success, 1 means validation failed, 2 means usage error. Strict mode counts warnings as failures. | [CLI](bin/acc-validate.mjs) and [validator](lib/openapi-validator.mjs) |
| Parser or runtime implementer | [Versioned vectors](conformance/v1/vectors.json) pair inputs with observable outcomes. The [reference checker](scripts/check-conformance.mjs) tests corpus consistency. | [Profiles](conformance/PROFILES.md) and [coverage](conformance/v1/COVERAGE.md) |

The repository exposes no hosted execution API. The
[safety guide](SAFETY_GOVERNANCE_GUIDE.md) describes integration responsibilities.
The [repository self-assessment](SECURITY_SELF_ASSESSMENT.md) records its own
assessment date, scope and threat analysis.
