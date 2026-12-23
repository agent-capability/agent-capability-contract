# Reviewing sensitive reads, batches and business effects

[简体中文](README.zh-CN.md)

A masked lookup and an export can both use GET. The export leaves a copy
outside the service. Ask who a single call can affect and what remains after
it finishes. The risk ratings here illustrate choices by synthetic services.

## Compare two versions of a contact service

Run `npm ci` in the repository root, then use these offline checks.

```sh
npm run --silent acc -- validate --strict examples/effects/needs-review.yaml
npm run --silent acc -- explain examples/effects/needs-review.yaml --review-effects
npm run --silent acc -- diff examples/effects/contacts.yaml examples/effects/needs-review.yaml --review-effects
npm run --silent acc -- explain examples/effects/contacts.yaml --review-effects --fail-on-review
```

The [weakened version](needs-review.yaml) deliberately passes v1 validation.
Do not deploy it. The second command reports seven findings. The third also
reveals scope reuse, removal of explicit risk and relaxed approval. The
[reference version](contacts.yaml) passes the final review gate.

| Operation | Example declaration | Checks left to the service |
|---|---|---|
| `readContact` | One masked row, medium risk, required subject, sensitive audit | Ownership, field filtering, masking |
| `exportContacts` | Dedicated `contact.export` scope, high risk, always approve | Membership, row limits and destination |
| `sendNotices` | High risk, always approve, 1–50 recipients | Consent, duplicates, retries and delivery |

## Compare four refund operations

The [refund example](refunds.yaml) uses integer minor units in one currency.

```sh
npm run --silent acc -- simulate examples/effects/refunds.yaml --operation requestRefund --args '{"order_id":"a1","amount_minor":100000}'
npm run --silent acc -- simulate examples/effects/refunds.yaml --operation requestRefund --args '{"order_id":"a1","amount_minor":100001}'
```

| Operation | Effect | Approval at `100000` | Approval at `100001` |
|---|---|---|---|
| `quoteRefund` | Calculate only | None | None |
| `requestRefund` | Create a withdrawable request | None | Required |
| `settleRefund` | Initiate a transfer | Required | Required |
| `settleBatch` | Initiate 1–20 transfers | Entire batch | Entire batch |

For a batch use `{"transfers":[{"order_id":"a1","amount_minor":100000}]}`.
One invalid item causes argument rejection before approval. Exposure remains
`unknown` without the necessary context. `no_approval_intent` grants no
authority. The service still checks ownership, refundable balance, aggregate
limits and duplicates, and reconciles partial results.

## Optional effect metadata

Add the [experimental annotation](../../schemas/experimental/effect-preview.schema.json)
beside `x-agent-capability` on the OpenAPI operation. It can be omitted entirely.

```yaml
x-acc-effect-preview:
  kinds: [read, export]
  target: customer.contact
  cardinality: bulk
  data: sensitive
  reversibility: irreversible
  rationale: The recipient keeps a copy.
```

- List all relevant `kinds`. Use an object class for `target`. Keep identifiers,
  addresses, accounts and personal data out of the annotation.
- Use the maximum impact of a single call for `cardinality`. A single group
  ID can select a batch. Mark uncertain dimensions `unknown`.
- The optional `rationale` stays in the source. The CLI omits its text.
- `explain --review-effects` lists findings. `diff --review-effects` compares
  annotations. Rationale-only changes are informational. Use `--fail-on-review`
  for exit 1 on review items. `--strict` still applies to validation warnings.
- `validate` and `simulate` ignore the annotation. Removing it must preserve
  risk, subject, approval and audit intent. A clean review cannot establish
  that any service enforces the declaration.
