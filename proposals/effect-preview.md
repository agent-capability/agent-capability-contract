# Effect descriptions for contract review

| State | Created | Compatibility target |
|---|---|---|
| Draft | 2026-12-23 | OpenAPI authoring experiment alongside ACC v1 |

## Question

Can a reviewer tell what one invocation actually does? `risk.level` records a
judgment. `execution.readonly` addresses business state. `audit.sensitive`
concerns logging. None distinguishes one masked lookup from an export of a
whole group, or a pending request from its settlement. A single group ID
may select thousands of rows. Counting input array elements misses that case.

Test a small vocabulary alongside existing declarations before considering
any portable field. This draft proposes **no normative change**. It leaves
authorization, data classification rules, dollar limits, aggregation,
reconciliation and human approval workflows with the deployment.

## Proposed experiment

Place one `x-acc-effect-preview` on an OpenAPI operation beside its existing
`x-agent-capability`. The [complete example](../examples/effects/contacts.yaml)
keeps every control in fields v1 understands.

```yaml
x-agent-capability:
  version: 1
  enabled: true
  scope: contact.export
  risk: {level: high}
  subject: {required: true}
  audit: {sensitive: true}
  approval: {required: true}
  execution: {readonly: true}
x-acc-effect-preview:
  kinds: [read, export]
  target: customer.contact
  cardinality: bulk
  data: sensitive
  reversibility: irreversible
  rationale: A delivered copy cannot be recalled.
```

The [experimental schema](../schemas/experimental/effect-preview.schema.json)
defines a closed object for review. All dimensions are required when present.
There are no inferred values. `rationale` is optional.

| Field | Meaning for this experiment |
|---|---|
| `kinds` | Nonempty set of actions. `read` retrieves, `compute` derives a result, `request` creates a pending request, `change` updates state, `delete` removes it, `export` delivers a copy, `notify` contacts recipients and `transfer` initiates a transfer of value. |
| `target` | Object class, 1–80 lowercase ASCII letters, digits, dots, underscores or hyphens, starting with a letter. No identifiers, users, addresses or account numbers. |
| `cardinality` | Maximum scope per call. `single` affects at most one target, `bulk` can affect several, `unknown` leaves the bound unresolved. |
| `data` | Most sensitive data reached in the call, including its outputs. `public`, `internal`, `sensitive` or `unknown` are local labels. |
| `reversibility` | `not_applicable` for a pure computation or lookup, `reversible` for an undoable result, `irreversible` for effects such as a delivered copy, or `unknown`. A compensating transaction can leave the first effect intact. |
| `rationale` | A short, nonblank explanation up to 500 characters for reviewers reading the source. |

These are author assertions. Validation cannot establish their truth.
The preview has no independent version negotiation. Older readers ignore it.
New or malformed forms fail the experimental check as a unit and supply no
partial metadata. The normal v1 version, extraction and unknown-field rules
continue to apply to the ACC declaration.

## Observable behavior

[Review code](../lib/effects.mjs) runs only for `explain --review-effects`
or `diff --review-effects`. It never inspects operation names, scope text or
descriptions to guess consequences. The regular v1 risk calculation runs first.
Changing the preview cannot change risk, exposure, approval, audit or execution.

For `explain` the status is `absent`, `present` or `invalid`. The following
questions are deliberately conservative review prompts. Deployments can
resolve them differently. No fixed mapping from effects to risk is proposed.

| Finding | Trigger |
|---|---|
| `effect_invalid` | Annotation fails the preview schema. |
| `sensitive_read_default` | A read uses default risk despite a sensitive data or audit hint. Reads include explicit readonly, GET with readonly omitted, and declared read or export. |
| `high_without_approval` | High risk with neither unconditional nor conditional approval. |
| `sensitive_audit`, `sensitive_subject` | Sensitive data without the corresponding audit or trusted subject flag. |
| `bulk_risk`, `consequence_risk` | A bulk call, irreversible result, delivery, deletion or transfer with a rating below high. |
| `readonly_conflict`, `reversibility_conflict` | Request, state change, notification, deletion or transfer with readonly true or reversibility marked inapplicable. |
| `effect_unknown` | At least one unresolved dimension. |

The two checks based on v1 risk and audit or approval can run even without a
valid annotation. `diff` compares matching operations. Added, removed,
corrected, newly malformed or materially changed annotations flag enabled
operations. Kind order is immaterial. Changes solely to the rationale are
informational. Full-operation additions and removals retain ordinary diff
behavior. Use `explain` to check the final document even when the diff is
empty. Only `--fail-on-review` turns review items into exit 1.

## Compatibility, alternatives and cost

Keep the experiment in an operation extension. An author can delete it
without losing any control. Existing v1 readers may drop the entire annotation.
Record conservative fallback choices explicitly in v1. Never use the preview
as a source of trust, proof of consent, replay protection or logging permission.
A local review gate can miss omitted or misleading annotations. Review output
omits rationale text, but exposes target labels. Use only synthetic examples.

Free prose is cheaper but hard to compare. A single action enum loses mixed
effects. Rich per-target graphs or new policy expressions would duplicate
business logic. The small set also has costs. Teams must agree on object
classes, update annotations, handle generators dropping extensions and measure
false positives. A future portable advisory addition would need minor-release
review. Any mandatory restriction ignored by older readers needs a safe
fallback, negotiation or a new major family.

## Evidence needed for a decision

The [examples](../examples/effects/README.md) and [review tests](../test/effects.test.mjs)
demonstrate local behavior. The [two policy implementations](../conformance/interop/README.md)
check the underlying v1 choices. Neither supplies independent adoption evidence
for this vocabulary. No released vector evaluates the annotation.

Try the same cases with two independent users of different tooling, such as
an API catalog reviewer and a gateway policy author. Record which omissions
were found, which prompts were false positives and what survived regeneration.
Can different teams agree on reversal after delivery? Can a single target
represent an operation that both changes a record and sends a message?
If prose or service-specific extensions work as well, keep this outside core.
