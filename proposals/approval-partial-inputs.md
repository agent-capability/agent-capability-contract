# ACC proposal for approval comparisons on partial input

- State: Draft
- Created: 2026-12-23
- Target: Open question for the ACC v1 family

## Problem and scope

A JSON input schema may allow an omitted amount or an explicit null. With
`amount > 1000` and `priority == urgent`, an urgent request without an amount
used to produce approval intent or a checker error depending on the order
of the two rules. Neither rule needs business data. Handling this at the
comparison boundary lets independent consumers agree about the same input.

This draft adds no field, expression syntax, binding-specific path syntax,
authorization, approval workflow, retry or aggregate-limit rule. The
[released specification](../SPEC.md#46-approval) remains authoritative.
The following candidate behavior is implemented by the local tools and is
not a new v1 conformance obligation.

## Example

The [synthetic request](../examples/review/after.yaml) has a required
priority and an optional amount which may be null.

```yaml
approval:
  when:
    - {param: amount, op: '>', value: 1000}
    - {param: priority, op: '==', value: urgent}
```

## Proposed comparison behavior

1. Validate the declaration, references, condition operands and input schema
   first. Unsupported versions and unknown fields retain existing v1 behavior.
   Invalid invocation arguments are rejected even for unconditional approval,
   including a missing required property or an illegal null.
2. A schema-valid absent path has no JSON value. Only `exists` gives a definite
   negative for that absence. All other operators report an unresolved comparison.
3. For a permitted null, `exists` is false. Compare null as a JSON value for
   `==`, `!=` and `in`. Numeric comparison and `contains` on null are unresolved.
   Do not fill defaults, convert strings to numbers or use truthiness.
4. An unconditional requirement or any definite match produces approval
   intent, even if another condition is unresolved. Retain unresolved
   comparisons for diagnostics. Otherwise a remaining unresolved comparison
   yields `indeterminate`. Only a fully evaluated non-match or an empty list
   yields `no_approval_intent`. Condition order cannot change the decision.
5. Stop on an indeterminate result and diagnose the input. Do not infer an
   authorization decision. A deployment can require a complete input before
   dispatch or impose its own stricter review.

## Compatibility and alternatives

The existing required `value` for comparisons other than `exists`, numeric
threshold type and array operand for `in` are independent structural checks
from SPEC §4.6. Aligning Schema and CLI for them does not require this draft.

Some older implementations may skip, reject or throw on an absent operand.
Treating every missing input as a non-match could silently weaken an intended
approval. Rejecting every omission as invalid would contradict the native
schema and would lose a definite match in another rule. A new mandatory
decision would require a compatibility decision, potentially a new major
family or negotiation. Until review, declare approval-critical operands
required and non-null in the native schema when possible, or require
unconditional approval. Never rely on older consumers recognizing a new outcome.

## Evidence, cost and open questions

[Checker](../scripts/check-conformance.mjs) and
[simulation](../lib/review.mjs) share one [evaluator](../lib/semantics.mjs).
The [authoring matrix](../conformance/authoring/approval.json) pairs five
declarations with ten argument sets. The [tests](../test/approval.test.mjs)
cover the other operators and binding validation. An independent
[Python policy implementation](../conformance/interop/README.md) agrees on
the same matrix using resolved inputs. Both code paths live in this repository.
The released format 1 corpus is unchanged.

Collect deployment evidence from independently maintained consumers, including
a gateway that resolves the binding itself. Measure diagnostic and migration
costs, especially for consumers with binary results.
Review whether the unresolved state belongs in a future corpus format and
whether a portable failure category can cover it without changing v1 behavior.
