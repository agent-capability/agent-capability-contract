import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { diffCapabilities } from '../lib/diff.mjs';
import { reviewEffects } from '../lib/effects.mjs';
import { inspectOpenApiFile } from '../lib/openapi-validator.mjs';
import { explainCapability, simulateCapability } from '../lib/review.mjs';
import { resolveRisk } from '../lib/semantics.mjs';
import { readJson } from '../scripts/conformance-cases.mjs';
import { businessCases } from '../conformance/interop/business.mjs';

const base = {
  kinds: ['read', 'compute'], target: 'item.quote', cardinality: 'single',
  data: 'internal', reversibility: 'not_applicable',
};
function capability(effectPreview, fields = {}, method = 'GET') {
  const declaration = { version: 1, enabled: true, scope: 'item.read', ...fields };
  return { method, path: '/items', declaration, risk: resolveRisk(declaration, method), effectPreview };
}
const codes = (op) => reviewEffects(op).findings.map((item) => item.code);

test('unannotated documents can be reviewed using only explicit ACC signals', () => {
  const audit = { sensitive: true };
  const op = capability(undefined, { audit });
  assert.equal(reviewEffects(op).status, 'absent');
  assert.deepEqual(codes(op), ['sensitive_read_default']);
  assert.deepEqual(codes(capability(undefined, { audit }, 'POST')), []);
  assert.deepEqual(codes(capability(undefined, { audit, execution: { readonly: true } }, 'POST')),
    ['sensitive_read_default']);
  assert.deepEqual(codes(capability(undefined, { risk: { level: 'high' } })), ['high_without_approval']);
  assert.deepEqual(codes(capability(undefined, { risk: { level: 'high' }, approval: { required: true } })), []);
  assert.deepEqual(codes(capability(undefined, { scope: 'dangerous.delete', guidance: { returns: 'Sensitive' } })), []);
});

test('experimental findings describe consequences without changing the effective risk', () => {
  const effect = { ...base, kinds: ['transfer'], cardinality: 'bulk', data: 'sensitive' };
  const op = capability(effect, { execution: { readonly: true } }, 'POST');
  const snapshot = structuredClone(op);
  assert.deepEqual(codes(op), ['sensitive_read_default', 'sensitive_audit', 'sensitive_subject',
    'bulk_risk', 'consequence_risk', 'readonly_conflict', 'reversibility_conflict']);
  assert.deepEqual(op, snapshot);
  assert.equal(op.risk.level, 'low');
  assert.deepEqual(codes(capability({ ...base, data: 'unknown', cardinality: 'unknown' })), ['effect_unknown']);
  for (const kind of ['request', 'change', 'delete', 'notify']) {
    const op = capability({ ...base, kinds: [kind], reversibility: 'reversible' }, { execution: { readonly: true } });
    assert.ok(codes(op).includes('readonly_conflict'), kind);
  }
});

test('invalid preview metadata produces one bounded diagnostic without using partial values', () => {
  for (const preview of [
    null, [], {}, { ...base, kinds: [] }, { ...base, kinds: ['read', 'read'] },
    { ...base, kinds: ['unknown_operation'] }, { ...base, target: 'Private token' },
    { ...base, data: 'sensitive', privateKey: 'privateValue' }, { ...base, rationale: '  ' },
    { ...base, cardinality: 'all' }, { ...base, reversibility: false },
  ]) {
    const result = reviewEffects(capability(preview));
    assert.equal(result.status, 'invalid');
    assert.equal(result.effect, undefined);
    assert.deepEqual(result.findings.map((f) => f.code), ['effect_invalid']);
    assert.doesNotMatch(JSON.stringify(result), /private|unknown_operation/i);
  }
});

test('diff compares effect sets, treats rationale as prose, and handles missing or malformed metadata', () => {
  const diff = (from, to, enabled = true) =>
    diffCapabilities([capability(from, { enabled })], [capability(to, { enabled })]);
  assert.deepEqual(diff(base, { ...base, kinds: ['compute', 'read'] }), []);
  const [info] = diff(base, { ...base, rationale: 'secret' });
  assert.equal(info.code, 'effect_rationale_changed');
  assert.equal(info.review, false);
  assert.doesNotMatch(JSON.stringify(info), /secret/);
  for (const [from, to, code] of [
    [undefined, base, 'effect_added'], [base, undefined, 'effect_removed'],
    [base, null, 'effect_invalid'], [null, base, 'effect_corrected'],
    [base, { ...base, data: 'sensitive' }, 'effect_changed'],
  ]) {
    const [item] = diff(from, to);
    assert.equal(item.code, code);
    assert.equal(item.experimental, true);
    assert.equal(item.review, true);
    assert.equal(diff(from, to, false)[0].review, false);
  }
});

test('the business examples retain their v1 simulation results with review enabled and disabled', async () => {
  await businessCases();
  for (const [name, expected] of Object.entries(readJson('conformance/interop/business.json'))) {
    const file = fileURLToPath(new URL('../examples/effects/' + name + '.yaml', import.meta.url));
    const plain = await inspectOpenApiFile(file);
    const reviewed = await inspectOpenApiFile(file, { includeEffects: true });
    assert.deepEqual(plain.report, reviewed.report);
    for (const [i, annotated] of reviewed.capabilities.entries()) {
      const original = plain.capabilities[i];
      assert.equal(explainCapability(original).effect_review, undefined);
      const { effect_review, ...rest } = explainCapability(annotated, { showValues: true });
      assert.equal(effect_review.status, 'present');
      assert.deepEqual(rest, explainCapability(original, { showValues: true }));
      if (name !== 'needs-review') assert.deepEqual(effect_review.findings, []);
      for (const [args] of expected[annotated.operationId].samples) {
        const context = { scope_allowed: true, trusted_subject: true };
        assert.deepEqual(simulateCapability(original, args, context), simulateCapability(annotated, args, context));
      }
    }
  }
});

test('a single over-limit batch fails validation before its unconditional approval', async () => {
  const file = fileURLToPath(new URL('../examples/effects/refunds.yaml', import.meta.url));
  const { capabilities } = await inspectOpenApiFile(file);
  const batch = capabilities.find((op) => op.operationId === 'settleBatch');
  const transfers = Array.from({ length: 20 }, (_, i) => ({ order_id: 'a' + i, amount_minor: 1 }));
  assert.equal(simulateCapability(batch, { transfers }).decision, 'approval_required');
  transfers.push({ order_id: 'a20', amount_minor: 1 });
  assert.equal(simulateCapability(batch, { transfers }).decision, 'reject_invalid_arguments');
});
