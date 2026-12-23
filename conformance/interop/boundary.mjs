// Supplementary checks outside the published corpus. Keep the inputs
// independent of the predictions made by either evaluator.
export function boundaryCases() {
  const base = { version: 1, enabled: true, scope: 'item.review' };
  const checks = [];
  for (const [id, rule] of [
    ['missing-operand', { op: '==' }],
    ['string-threshold', { op: '>=', value: '2' }],
    ['non-array-in', { op: 'in', value: 2 }],
    ['empty-path-segment', { op: 'exists', param: 'a..b' }],
  ]) {
    const declaration = { ...base, approval: { when: [{ param: 'item', ...rule }] } };
    checks.push({ id, kind: 'declaration', input: { declaration },
      expected: { valid: false, diagnostic: 'invalid_declaration' } });
  }

  function compare(id, type, op, value, actual, decision) {
    const rule = { param: 'entry.item', op, value };
    const declaration = { ...base, approval: { when: [rule] } };
    const entry = { type: 'object', properties: { item: { type } } };
    const parameter_schema = { type: 'object', properties: { entry } };
    const args = actual === undefined ? {} : { entry: { item: actual } };
    checks.push({ id, kind: 'approval', input: { declaration, parameter_schema, args }, expected: { decision } });
  }
  compare('nested-boolean', 'object', '==', { codes: [1] }, { codes: [true] }, 'no_approval_intent');
  compare('unordered-keys', 'object', '==', { p: 1, q: 2 }, { q: 2, p: 1 }, 'approval_required');
  compare('ordered-items', 'array', '!=', [1, 2], [2, 1], 'approval_required');
  compare('missing-inequality', 'string', '!=', 'x', undefined, 'indeterminate');
  compare('member-null', ['integer', 'null'], 'in', [null, 2], null, 'approval_required');
  compare('null-substring', ['string', 'null'], 'contains', 'x', null, 'indeterminate');
  compare('member-boolean', 'array', 'contains', { code: 1 }, [{ code: true }], 'no_approval_intent');
  compare('equal-bound-gte', 'number', '>=', 2.5, 2.5, 'approval_required');
  compare('equal-bound-lte', 'integer', '<=', 0, 0, 'approval_required');
  compare('equal-bound-lt', 'integer', '<', 0, 0, 'no_approval_intent');
  return checks;
}
