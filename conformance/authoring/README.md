# Authoring regression cases

[approval.json](approval.json) is a tool regression matrix outside the released v1 corpus.
Each row uses the same JSON input schema. Every entry in `expected` maps by
index to one declaration in `variants`. The typo case intentionally tests
unknown-field tolerance and the separate author warning.

Run `npm run conformance:check` for the published corpus and this separately
reported matrix. Run `npm test` to also check the same matrix through OpenAPI
ingestion and simulation. The two paths share a comparison implementation.

Use [the interoperability check](../interop/README.md) to run these same
cases against a separate Python policy component and the JavaScript code.

The [draft](../../proposals/approval-partial-inputs.md) explains incomplete
comparisons. These cases do not change the [v1 corpus](../v1/README.md),
its counts, claim requirements, or the format 1 spelling of `allow`.
