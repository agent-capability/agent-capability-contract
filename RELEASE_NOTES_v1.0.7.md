# ACC v1.0.7

A read-only API can return one masked contact or export a whole group. Both
can pass structural validation. ACC 1.0.7 helps reviewers see which risk,
subject and approval rules apply before an operation is ever invoked.

This patch updates authoring tools and corrects checks against existing
ACC v1 rules. Keep `version: 1` in your declarations. The OpenAPI binding,
core field set and the 48 published conformance cases retain their meaning.

## Review a contract locally

Use Node.js 20 or later. The following commands use the examples included
in the [npm package](https://www.npmjs.com/package/agent-capability-contract/v/1.0.7).

```sh
npm install --save-dev --save-exact agent-capability-contract@1.0.7
examples=node_modules/agent-capability-contract/examples
npx acc --version
npx acc explain "$examples/review/after.yaml" --operation requestRefund
npx acc diff "$examples/review/before.yaml" "$examples/review/after.yaml"
npx acc simulate "$examples/review/after.yaml" --operation requestRefund --args '{"priority":"urgent"}'
```

- `explain` reports effective risk and its source, input names, trusted-subject
  requirements and approval rules. String and structured operands are summarized
  by default. Use synthetic data for local tests.
- `diff` shows five review items in this example, including reuse of a read
  scope for a new export. Add `--fail-on-review` to make those items fail a CI job.
- `simulate` reports `approval_required` for the urgent request even when
  the optional amount is missing. No command calls a business service.
  Simulation cannot authorize an invocation.

The original `acc-validate` executable and its validation report remain
available. Both executable names use the same entry point.

## Check existing CI configurations

- The declaration schema now catches missing comparison values, empty
  path segments, nonnumeric thresholds and non-array operands for `in`.
  These requirements already apply under section 4.6 of the specification. Check
  declarations previously accepted by schema-only validation. The CLI also
  checks the final reference for `exists`.
- Likely misspellings such as `approval.requried` produce a warning.
  Unknown fields remain ignored. Jobs with `--strict` now fail on these
  warnings. Review the reported path and correct the intended control.
- The checker and simulator evaluate approval conditions independently of
  rule order. Invalid arguments are rejected first. An unconditional
  requirement or any definite match still creates approval intent. If
  only unresolved comparisons remain alongside non-matches, the tools
  return `indeterminate` and simulation exits 1. This outcome remains
  [under review](https://github.com/agent-capability/agent-capability-contract/blob/v1.0.7/proposals/approval-partial-inputs.md).
  The format 1 label `allow` means only that the rules produced no approval intent.

## Optional review of business effects

```sh
npx acc explain "$examples/effects/needs-review.yaml" --review-effects
npx acc explain "$examples/effects/contacts.yaml" --review-effects --fail-on-review
```

The first example deliberately raises seven findings. The second passes
the review gate. The new examples also cover notices, refund requests and
batch settlement. The optional OpenAPI operation annotation
`x-acc-effect-preview` is experimental and sits beside `x-agent-capability`.
Only `explain` and `diff` with `--review-effects` read it. Keep all controls
in the v1 declaration and in the receiving service.

## Reproduce the policy comparison

The [repository check](https://github.com/agent-capability/agent-capability-contract/tree/v1.0.7/conformance/interop)
compares JavaScript and a separate Python policy evaluator with fixed
expectations. It covers all 48 published cases and 115 supplementary cases.
Python consumes bound JSON inputs. The JavaScript reader resolves OpenAPI
for the business examples. These are local results and confer no external
runtime certification. Python is only needed to run the cross-language check.

[Quickstart](https://github.com/agent-capability/agent-capability-contract/blob/v1.0.7/QUICKSTART.md) · [中文快速上手](https://github.com/agent-capability/agent-capability-contract/blob/v1.0.7/QUICKSTART.zh-CN.md) · [Changes since v1.0.6](https://github.com/agent-capability/agent-capability-contract/compare/v1.0.6...v1.0.7)
