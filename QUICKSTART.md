# Add ACC to an Existing OpenAPI Service in Five Minutes

This guide adds one ACC declaration to an existing OpenAPI document and validates
the result. It does not require an ACC runtime or a business-system change.

The authoring validator is non-normative. The ACC specification and OpenAPI
binding remain authoritative.

## 1. Install the authoring validator

Run the published validator without installing it globally:

```bash
npx --yes agent-capability-contract@1.0.7 validate ./openapi.yaml
```

Or add the validator to a project:

```bash
npm install --save-dev agent-capability-contract@1.0.7
```

The package requires Node.js 20 or later.

## 2. Declare one existing operation

Find one operation in your OpenAPI document. A readonly operation is a useful
first candidate:

```yaml
paths:
  /orders/{order_id}:
    get:
      operationId: getOrder
      parameters:
        - name: order_id
          in: path
          required: true
          schema: {type: string}
      x-agent-capability:
        version: 1
        enabled: true
        scope: order.read
        risk:
          level: low
        subject:
          required: true
        execution:
          readonly: true
      responses:
        '200':
          description: Order details
```

The declaration says that this operation is explicitly exposed to an agent
surface, belongs to the `order.read` scope, is classified as low risk, requires
a trusted acting subject, and is readonly.

It does not grant the subject permission to read an order. The business system
still makes the final authorization decision.

Use `enabled: false` when you want to preserve a declaration without exposing
the operation to agents.

## 3. Validate your OpenAPI document

Run the validator:

```bash
npx acc-validate /absolute/path/to/openapi.yaml
```

Use JSON output in CI or another developer tool:

```bash
npx acc-validate \
  --format json \
  /absolute/path/to/openapi.yaml
```

Use strict mode when a document with no ACC declarations should fail:

```bash
npx acc-validate \
  --strict \
  /absolute/path/to/openapi.yaml
```

Exit codes are stable:

| Code | Meaning |
|---|---|
| `0` | Validation passed |
| `1` | At least one document failed, or strict mode promoted a warning |
| `2` | Invalid command-line usage |

## 4. Add conditional approval only when the input is declared

An approval condition must resolve to an OpenAPI parameter or a property in a
JSON request body:

```yaml
paths:
  /refunds:
    post:
      x-agent-capability:
        version: 1
        enabled: true
        scope: refund.create
        risk:
          level: high
        subject:
          required: true
        approval:
          when:
            - param: amount
              op: '>'
              value: 1000
      responses:
        '202':
          description: Request received
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [amount]
              properties:
                amount:
                  type: number
```

The validator rejects unresolved or ambiguous condition paths and rejects
comparison values that rely on implicit JSON type coercion.

See the complete [order service example](examples/openapi-order-service.yaml)
for read, write, approval, audit, and disabled-operation declarations in one
OpenAPI document.

## 5. Review a change offline

With the package installed in step 1, use the bundled examples below.
In a source checkout, use `examples=examples` and replace `npx acc` with
`npm run --silent acc --` after `npm ci`.

```sh
examples=node_modules/agent-capability-contract/examples
npx acc explain "$examples/review/after.yaml" --operation requestRefund
npx acc diff "$examples/review/before.yaml" "$examples/review/after.yaml"
npx acc simulate "$examples/review/after.yaml" --operation requestRefund --args '{"priority":"urgent"}'
```

The [baseline](examples/review/before.yaml) and [edited example](examples/review/after.yaml)
deliberately demonstrate weaker controls. Both executable names, `acc` and `acc-validate`, use the same CLI. The legacy validate command
and its JSON report are preserved.

- **explain** shows the effective risk and its source, scope, enabled state,
  subject requirement, approval rules, audit sensitivity and execution hints.
  Unset fields carry no affirmative guarantee. Conditions cannot override
  unconditional approval. The output summarizes free-text and composite
  operands by type and omits prompts, examples and schema defaults.
  Use `--show-values` only with reviewed samples to see the exact comparison
  literals. A question mark indicates an optional input. Listed body fields
  come from direct properties. Composed constraints are checked separately.
- **diff** compares two revisions of one service by HTTP method and path.
  The example reports five review items. A new export reuses `customer.read`,
  the declared risk drops, and subject and unconditional approval requirements
  are removed. An added enabled operation is itself a review item.
  A move is a removal and an addition. Exact scope reuse is flagged without
  assuming any prefix policy. Reordering ANY conditions or `in` members alone
  has no effect. Changes to input constraints or removed conditional coverage
  can require review even if the tool cannot prove a change in authority.
  It compares declarations and input schemas, not deployed routes or responses.
  Add `--fail-on-review` in CI to fail on items marked `review: true`.
- **simulate** accepts one JSON object of already typed arguments. Use a
  unique operation ID or `--operation 'POST /refunds/request'`. A single
  declaration is selected automatically. An operation name is never inferred
  from a scope. Supply either `--args` (default `{}`) or `--args-file file.json`.
  Use `--args-file -` for stdin to keep values out of command history.
  Use synthetic inputs. No credentials, network, approval service or model
  are needed. Input values are not echoed.

The optional `--scope-allowed true|false` and `--trusted-subject true|false`
flags supply hypothetical context. A disabled operation, denied scope or
explicitly absent required subject returns `not_exposed`. Missing context is
`unknown`. The separate approval simulation still runs. An eligible result
does not authorize any operation. No command invokes a business service.

| Arguments for the edited request | Local decision |
|---|---|
| `{"priority":"urgent"}` | `approval_required` even with amount missing |
| `{"priority":"normal","amount":1000}` | `no_approval_intent` |
| `{"priority":"normal","amount":1001}` | `approval_required` |
| `{"priority":"normal"}` or a null amount | `indeterminate` |
| `{"priority":"urgent","amount":"1001"}` | `reject_invalid_arguments` before any comparison |

The reference tools record all matched and unresolved zero-based condition
indexes. An unconditional requirement or any match takes precedence. Without
a match, an unavailable comparison returns `indeterminate` and requires
review. A missing or null input never matches `exists`. Schema-permitted
null is a value for equality and membership. These partial-input rules are
local tool behavior under review. The released format 1 label `allow` means
only `no_approval_intent`.

### Review business effects experimentally

```sh
examples=node_modules/agent-capability-contract/examples
npx acc explain "$examples/effects/needs-review.yaml" --review-effects
npx acc explain "$examples/effects/contacts.yaml" --review-effects --fail-on-review
```

The first document passes v1 checks but raises seven review items, including
a sensitive export using the GET default. The second passes the review gate.
In JSON, read `effect_review` on each capability and `review_count` on the
report. Add `--review-effects` to `diff` for changes to the optional
operation annotation. These prompts have no effect on validation, simulation
or ACC v1 policy. See the [examples and refund walkthrough](examples/effects/README.md).

### Mapping and diagnostics

Use the OpenAPI parameter names and the properties of the JSON body at
the top level of the argument object. Keep nested objects nested. Parameter
and body names must not collide. The simulator validates the body separately,
including closed schemas. With no remaining body fields, an optional body
is absent and a required body is checked as an empty object. There is no HTTP
deserialization, coercion, default insertion or format validation. Review tools
resolve acyclic local JSON Pointer references. Recursive schemas, remote
references and custom schema resolution contexts are unsupported. Isolate
untrusted input files because local references can reach other local files.

Use `--format json` for the validation reports plus `capabilities`, `changes`
or `simulation`. Invalid documents stop review before producing partial results.
The validator warns on likely misspelled ACC keys without enabling them or
rejecting other extension keys. `--strict` promotes warnings to failure.

Exit 0 means the check completed, including a definite blocked outcome.
Exit 1 covers validation failure, rejected arguments, indeterminate decisions
and failed review gates. Exit 2 indicates usage errors, including unreadable
or malformed JSON argument objects. Never use exit 0 as authorization.

## What the tool checks

- OpenAPI `3.0.x` and `3.1.x` YAML or JSON documents;
- operation-level placement of `x-agent-capability`;
- ACC v1 declaration structure;
- local and local-file `$ref` resolution;
- OpenAPI parameter and JSON request-body input mapping;
- `approval.when.param` resolution and ambiguity;
- comparison operator and JSON schema type compatibility;
- machine-readable diagnostics and stable exit codes.

## What the tool does not claim

- It is not a complete OpenAPI validator or linter.
- It does not fetch remote `$ref` targets.
- It does not evaluate dynamic business authorization.
- It does not execute approval workflows or business operations.
- Passing this authoring check is not an ACC implementation certification.

Next, read the [OpenAPI Binding](bindings/openapi.md) and the
[Implementer's Guide](IMPLEMENTER_GUIDE.md).
