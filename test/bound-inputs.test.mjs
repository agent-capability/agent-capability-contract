import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { inspectOpenApiFile } from '../lib/openapi-validator.mjs';
import { simulateCapability } from '../lib/review.mjs';
import { diffCapabilities } from '../lib/diff.mjs';

async function load(t, { schema, parameters, approval, legacy = false, required = true, external = {} }) {
  const dir = await mkdtemp(join(tmpdir(), 'acc-binding-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'components'));
  for (const [file, data] of Object.entries(external)) {
    await writeFile(join(dir, file), JSON.stringify(data));
  }
  const file = join(dir, 'openapi.json');
  const path = {
    parameters,
    post: {
      'x-agent-capability': { version: 1, enabled: true, scope: 'order.create', approval },
      requestBody: schema && { required, content: { 'application/json': { schema } } },
      responses: { 201: { description: 'Created' } },
    },
  };
  await writeFile(file, JSON.stringify({
    openapi: legacy ? '3.0.3' : '3.1.0', info: { title: 'Test', version: '1' },
    paths: { '/orders': path },
  }));
  return inspectOpenApiFile(file);
}

test('closed bodies stay separate from path inputs and nested item validation precedes approval', async () => {
  const source = new URL('../examples/openapi-catalog-service.yaml', import.meta.url);
  const { capabilities } = await inspectOpenApiFile(fileURLToPath(source));
  const op = capabilities.find((x) => x.operationId === 'changeProductPrice');
  const args = { product_id: 'P-1', price_minor: 100000, expected_version: 1 };
  const decide = (data) => simulateCapability(op, data).decision;
  assert.equal(decide(args), 'no_approval_intent');
  assert.equal(decide({ ...args, price_minor: 100001 }), 'approval_required');
  for (const invalid of [
    { price_minor: 100001, expected_version: 1 },
    { ...args, discount: 50 }, { ...args, product_id: 123 }, { ...args, expected_version: 0 },
  ]) assert.equal(decide(invalid), 'reject_invalid_arguments');
  const orders = await inspectOpenApiFile(join(import.meta.dirname, '../examples/openapi-order-service.yaml'));
  const create = orders.capabilities.find((x) => x.operationId === 'createOrder');
  const bad = { customer_id: 'A', items: [{ sku: 'X', quantity: '1' }] };
  assert.equal(simulateCapability(create, bad).decision, 'reject_invalid_arguments');
});

test('local references resolve relative to each source and defaults never fill missing arguments', async (t) => {
  const fixture = {
    schema: { $ref: './components/inputs.json#/Input' },
    external: {
      'components/inputs.json': { Input: {
        allOf: [{ type: 'object', properties: { payment: { $ref: './payment.json#/Payment' } } }],
      } },
      'components/payment.json': { Payment: {
        type: 'object', properties: { amount: { type: 'integer', minimum: 1, default: 11 } },
        examples: [{ $ref: 'https://example.invalid/literal' }],
      } },
    },
    approval: { when: [{ param: 'payment.amount', op: '>', value: 10 }] },
  };
  const { capabilities, report } = await load(t, fixture);
  assert.equal(report.valid, true);
  const simulate = (args) => simulateCapability(capabilities[0], args).decision;
  assert.equal(simulate({}), 'indeterminate');
  assert.equal(simulate({ payment: {} }), 'indeterminate');
  assert.equal(simulate({ payment: { amount: 0 } }), 'reject_invalid_arguments');
  assert.equal(simulate({ payment: { amount: 11 } }), 'approval_required');
  const clone = await load(t, fixture);
  assert.deepEqual(diffCapabilities(capabilities, clone.capabilities), []);
  fixture.external['components/payment.json'].Payment.properties.amount.minimum = 2;
  const altered = await load(t, fixture);
  assert.deepEqual(diffCapabilities(capabilities, altered.capabilities).map((c) => c.code), ['input_schema_changed']);
});

test('3.0 nullable, exclusive minimum and optional body presence retain binding semantics', async (t) => {
  const { capabilities } = await load(t, {
    legacy: true, required: false,
    schema: { type: 'object', required: ['amount'], properties: {
      amount: { type: 'number', nullable: true, minimum: 0, exclusiveMinimum: true },
    } },
    approval: { when: [{ param: 'amount', op: '==', value: null }] },
  });
  const simulate = (args) => simulateCapability(capabilities[0], args).decision;
  assert.equal(simulate({}), 'indeterminate');
  assert.equal(simulate({ other: true }), 'reject_invalid_arguments');
  assert.equal(simulate({ amount: 0 }), 'reject_invalid_arguments');
  assert.equal(simulate({ amount: null }), 'approval_required');
  assert.equal(simulate({ amount: 1 }), 'no_approval_intent');
});

test('ambiguous normalized names and unsupported references produce diagnostics, never a partial review', async (t) => {
  const q = { name: 'amount', in: 'query', schema: { type: 'integer' } };
  const ambiguous = await load(t, { parameters: [q], schema: { type: 'object', properties: { amount: q.schema } } });
  assert.equal(ambiguous.report.diagnostics[0].code, 'input_name_ambiguous');
  for (const ref of ['https://example.invalid/unfetched', '#/components/schemas/NotFound']) {
    const result = await load(t, { schema: { type: 'object', properties: { other: { $ref: ref } } } });
    assert.equal(result.report.valid, false);
    assert.equal(result.capabilities.length, 0);
    assert.match(result.report.diagnostics[0].code, /reference/);
  }
});

test('query parameters retain strict types and order-only changes have no diff', async (t) => {
  const parameters = [
    { name: 'status', in: 'query', schema: { type: 'boolean' } },
    { name: 'name', in: 'query', required: true, schema: { type: 'string' } },
  ];
  const left = await load(t, { parameters });
  const right = await load(t, { parameters: [...parameters].reverse() });
  assert.deepEqual(diffCapabilities(left.capabilities, right.capabilities), []);
  const simulate = (args) => simulateCapability(left.capabilities[0], args).decision;
  assert.equal(simulate({ name: 'case', status: false }), 'no_approval_intent');
  assert.equal(simulate({ name: 'case', status: 'false' }), 'reject_invalid_arguments');
  assert.equal(simulate({ name: 'case', unknown: true }), 'reject_invalid_arguments');
});

test('malformed schema constraints fail review even when the request body is optional', async (t) => {
  for (const bad of [{ required: 'amount' }, { $async: true }, { type: 'bool' }]) {
    const schema = { type: 'object', properties: { amount: { type: 'number' } }, ...bad };
    const result = await load(t, { schema, required: false });
    assert.equal(result.report.valid, false);
    assert.equal(result.report.diagnostics[0].code, 'input_schema_unsupported');
    assert.deepEqual(result.capabilities, []);
  }
});
