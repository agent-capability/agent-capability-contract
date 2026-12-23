# Local JavaScript and Python interoperability check

This experiment compares two policy evaluators with fixed expected results.
The Python implementation was written from the specification, schema,
OpenAPI binding, input format and partial-input draft, separately from the
JavaScript code and test answers. Both implementations live in this repository.
The exercise provides local cross-language evidence only. It makes no claim
about another organization, deployment, binding implementation or certification.

## Reproduce

Use Node.js 20 or newer, npm and Python 3.9 or newer available as `python3`.
Run in the repository root. Python uses only the standard library. It is
needed for this comparison and has no role in the installed authoring CLI.

```sh
npm ci
npm run check
npm run interop:check
npm run --silent interop:check -- --json > interop-report.json
```

The last command produces a portable report with group counts, failed case
IDs and outputs, and SHA-256 digests. The corpus digest covers the original
file bytes. Other digests fingerprint the runner's serialized JSON. Compare
reports from the same revision. Python unit test output goes to stderr.

### Local baseline on 2026-12-23

| Group | Checks | Scope |
|---|---:|---|
| [Published v1.0.7 corpus](../v1/vectors.json) | 48 | 5 declaration, 4 exposure, 14 approval, 24 risk, 1 audit |
| [Authoring matrix](../authoring/approval.json) | 50 | Five approval variants across ten argument sets |
| [Boundary cases](boundary.mjs) | 14 | Invalid rules, nested equality, missing values, nulls and thresholds |
| [Business examples](business.json) | 51 | Risk, audit and untrusted exposure for 10 operations, plus 21 argument sets |
| **Total** | **163** | All matched both evaluators and the expected result |

The published corpus file at this baseline has SHA-256
`5c5ccf977764f4ac8686d1db9c475853ed372ca78dbf580301ab07df9c654b84`.
No cases were skipped. Only the first group belongs to the published corpus.
The format 1 approval label `allow` is mapped to `no_approval_intent` for the comparison. It grants
no authority. `indeterminate` is a local outcome from the
[partial-input draft](../../proposals/approval-partial-inputs.md).

## How the comparison works

[The runner](check.mjs) passes only `kind` and `input` to
[JavaScript](../../scripts/conformance-cases.mjs) and to an isolated
[Python process](policy.py). Each returns an ordered sequence of observations.
A missing result, failed process, duplicate case ID or disagreement with an
expected value fails the command. Neither evaluator receives case labels,
the other evaluator's answer or the expected outcome.

For business examples the [adapter](business.mjs) uses the JavaScript OpenAPI
reader for local references and parameters. It separately checks the actual
simulation against each expected decision. The adapter accepts either
a required JSON object body or named parameters. It rejects mixed input
locations. The experimental effect annotation never enters either evaluator.

### Compare another implementation offline

Export the requests without expected answers, feed them to an implementation
and compare its ordered output. The middle command can be replaced by any
adapter implementing the JSON interface below.

```sh
node conformance/interop/check.mjs --requests > requests.json
python3 -I -B conformance/interop/policy.py < requests.json > observations.json
node conformance/interop/check.mjs --compare-stdin < observations.json
```

The last step compares that candidate and JavaScript with fixed expectations.
It does not launch Python. It emits a JSON report and exits nonzero on missing,
extra or mismatched results. Use only the synthetic fixtures from this checkout.

### Run the policy component directly

```sh
echo '[{"kind":"risk-default","input":{"declaration":{"version":1,"enabled":true,"scope":"order.read","execution":{"readonly":false}},"http_method":"GET"}}]' | python3 -I -B conformance/interop/policy.py
```

The result is `[{"effective_risk": "medium"}]`. Explicit readonly false takes
precedence over GET. Input is a JSON array of requests. Each includes a
complete `input.declaration` except when testing declaration errors.

| Kind | Other input | Output key |
|---|---|---|
| `declaration` | None | `valid` and, on failure, `diagnostic` |
| `risk-default` | Optional `http_method` | `effective_risk` |
| `audit-hint` | None | `audit_sensitive` |
| `exposure` | Explicit booleans `scope_allowed` and `trusted_subject` | `exposed` |
| `approval` | Resolved `parameter_schema` and typed `args` object | `decision` |

The Python component checks only the resolved JSON Schema fragment used in
these tests. It supports `type`, `enum`, `properties`, `required`, Boolean
`additionalProperties`, `items`, minimum and maximum values, lengths and
item counts. It ignores descriptive annotations. Unsupported schema
keywords, unbound condition paths and malformed requests stop the batch with
a nonzero exit. There is no YAML parsing, reference resolution, coercion or
default insertion in Python. Use numbers that round-trip across both languages.
This test cannot establish original wire precision or full JSON Schema support.

Neither path dispatches a call, verifies identity, implements an approval
workflow or checks final business authorization. See [profiles](../PROFILES.md)
for the additional evidence needed for implementation claims.
