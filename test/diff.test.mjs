import assert from 'node:assert/strict';
import test from 'node:test';
import { diffCapabilities } from '../lib/diff.mjs';

function capability(declaration = {}, operation = {}) {
  return {
    method: 'GET',
    path: '/orders',
    operationId: 'listOrders',
    declaration: { version: 1, enabled: true, scope: 'order.read', ...declaration },
    inputSchema: {},
    risk: { level: 'low', source: 'openapi.get' },
    ...operation,
  };
}

const codes = (changes) => changes.map(({ code }) => code);
const reviews = (changes) => codes(changes.filter(({ review }) => review));

test('diff matches method and path alone, reporting scope reuse and stable order', () => {
  const read = capability();
  const write = capability({}, { method: 'POST', risk: { level: 'medium', source: 'fallback' } });
  const renamed = capability({}, { operationId: 'findOrders' });
  const disabled = capability({ enabled: false }, { path: '/archive' });
  const changes = diffCapabilities([read], [write, renamed, disabled]);
  assert.deepEqual(changes, diffCapabilities([read], [disabled, renamed, write]));
  assert.ok(changes.every(({ scope }) => scope === 'order.read'));
  assert.deepEqual(changes.map(({ operation, code }) => [operation, code]), [
    ['GET /archive', 'capability_added'],
    ['GET /orders', 'operation_id_changed'],
    ['POST /orders', 'capability_added'],
    ['POST /orders', 'scope_reused'],
  ]);
  assert.deepEqual(reviews(changes), ['capability_added', 'scope_reused']);
  const moved = diffCapabilities([read], [capability({}, { path: '/export' })]);
  assert.deepEqual(codes(moved), ['capability_added', 'scope_reused', 'capability_removed']);
  assert.equal(moved.at(-1).review, false);
  assert.equal(moved.at(-1).scope, 'order.read');
});

test('diff tracks newly enabled and reassigned scopes, ignoring inactive peers', () => {
  const read = capability();
  const other = { path: '/history', operationId: 'history' };
  const disabled = capability({ enabled: false }, other);
  const enabled = capability({}, other);
  const switched = capability({ scope: 'history.read' }, other);
  assert.deepEqual(reviews(diffCapabilities([read, disabled], [read, enabled])),
    ['capability_enabled', 'scope_reused']);
  assert.deepEqual(reviews(diffCapabilities([read, switched], [read, enabled])),
    ['scope_changed', 'scope_reused']);
  assert.equal(diffCapabilities([enabled], [switched])[0].scope, 'history.read');
  assert.deepEqual(codes(diffCapabilities([disabled], [read, disabled])), ['capability_added']);
  assert.deepEqual(codes(diffCapabilities([enabled], [disabled])), ['capability_disabled']);
  assert.deepEqual(reviews(diffCapabilities([enabled], [disabled])), []);
  assert.deepEqual(reviews(diffCapabilities([], [read, enabled])),
    ['capability_added', 'scope_reused', 'capability_added', 'scope_reused']);
});

test('diff distinguishes governance reductions from tightened controls and changes of risk source', () => {
  const strict = capability({
    risk: { level: 'high' },
    subject: { required: true },
    approval: { required: true },
    audit: { sensitive: true },
  }, { risk: { level: 'high', source: 'risk.level' } });
  const implicit = capability();
  const relaxed = diffCapabilities([strict], [implicit]);
  assert.deepEqual(reviews(relaxed), [
    'risk_lowered', 'risk_source_changed', 'subject_required_changed',
    'approval_required_changed', 'audit_sensitive_changed',
  ]);
  assert.equal(relaxed[0].before, 'high');
  assert.equal(relaxed[0].after, 'low');
  const tightened = diffCapabilities([implicit], [strict]);
  assert.ok(codes(tightened).includes('risk_raised'));
  assert.deepEqual(reviews(tightened), []);
  const explicit = capability({ risk: { level: 'low' } }, { risk: { level: 'low', source: 'risk.level' } });
  assert.deepEqual(reviews(diffCapabilities([explicit], [implicit])), ['risk_source_changed']);
});

test('diff ignores ANY and in ordering, duplicate rules, object key order and unknown ACC metadata', () => {
  const exists = { param: 'note', op: 'exists' };
  const member = { param: 'role', op: 'in', value: ['guest', { id: 1, names: ['a', 'b'] }], label: 'Role' };
  const rearranged = { ...member, value: [{ names: ['a', 'b'], id: 1 }, 'guest', 'guest'], future: true };
  const from = capability({
    approval: { when: [exists, member] },
  }, { inputSchema: { b: {}, a: { type: 'string' } } });
  const to = capability({
    approval: { required: false, when: [rearranged, { ...exists, value: 0 }, rearranged] },
    execution: { future: true },
    audit: { sensitive: false },
    guidance: { future: true },
    future: true,
  }, { inputSchema: { a: { type: 'string' }, b: {} } });
  assert.deepEqual(diffCapabilities([from], [to]), []);
  rearranged.value[0].names.reverse();
  assert.deepEqual(reviews(diffCapabilities([from], [to])), ['approval_conditions_changed']);
});

test('diff identifies changes to ANY coverage and respects unconditional approval', () => {
  const amount = { param: 'amount', op: '>', value: 1000 };
  const extra = { param: 'urgent', op: '==', value: true };
  const single = capability({ approval: { when: [amount] } });
  const both = capability({ approval: { when: [extra, amount] } });
  const always = capability({ approval: { required: true } });
  assert.deepEqual(reviews(diffCapabilities([single], [both])), []);
  assert.deepEqual(reviews(diffCapabilities([both], [single])), ['approval_conditions_changed']);
  assert.deepEqual(reviews(diffCapabilities([both], [always])), []);
  assert.deepEqual(reviews(diffCapabilities([always], [both])), ['approval_required_changed']);
});

test('diff checks execution hints, including removing a rate limit or changing its window', () => {
  const limited = capability({ execution: {
    readonly: true, idempotent: true, timeout_ms: 1000, rate_limit: { count: 5, window: '1h' },
  } }, { risk: { level: 'low', source: 'execution.readonly' } });
  assert.deepEqual(reviews(diffCapabilities([limited], [capability()])),
    ['readonly_changed', 'idempotent_changed', 'timeout_ms_changed', 'rate_limit_changed']);
  const rate = (count, window) => capability({ execution: { rate_limit: { count, window } } });
  assert.deepEqual(reviews(diffCapabilities([rate(5, '1h')], [rate(4, '1h')])), []);
  assert.deepEqual(reviews(diffCapabilities([rate(5, '1h')], [rate(6, '1h')])), ['rate_limit_changed']);
  assert.deepEqual(reviews(diffCapabilities([rate(5, '1h')], [rate(4, '1m')])), ['rate_limit_changed']);
});

test('diff omits sensitive metadata, condition operands, schema contents and free text', () => {
  const secret = 'private-example';
  const edited = capability({
    guidance: { when_to_use: secret, examples: [{ name: secret }] },
    approval: { when: [{ param: 'id', op: '==', value: secret, label: secret }], prompt: secret },
  }, { inputSchema: { default: secret } });
  const changes = diffCapabilities([capability()], [edited]);
  assert.deepEqual(codes(changes),
    ['approval_conditions_changed', 'approval_text_changed', 'input_schema_changed', 'guidance_changed']);
  assert.deepEqual(reviews(changes), ['input_schema_changed']);
  assert.ok(!JSON.stringify(changes).includes(secret));
});
