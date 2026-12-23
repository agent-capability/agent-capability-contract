import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import { inspectOpenApiFile, validateOpenApiFile } from '../lib/openapi-validator.mjs';
import { simulateCapability } from '../lib/review.mjs';
import { evaluateApproval } from '../lib/semantics.mjs';

const readJson = async (name) => JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'));
const matrix = await readJson('../conformance/authoring/approval.json');
const declarationSchema = await readJson('../schemas/acc.v1.schema.json');
const checkDeclaration = new Ajv2020({ strict: false, strictNumbers: true }).compile(declarationSchema);

async function fixture(t, approval, schema = matrix.parameter_schema, fields = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'acc-approval-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'example.json');
  const declaration = { version: 1, scope: 'refund.request.create', enabled: true, approval, ...fields };
  const operation = {
    operationId: 'requestRefund',
    'x-agent-capability': declaration,
    requestBody: { required: true, content: { 'application/json': { schema } } },
    responses: { 202: { description: 'Received' } },
  };
  await writeFile(file, JSON.stringify({
    openapi: '3.1.0', info: { title: 'ACC test', version: '1' },
    paths: { '/refunds/request': { post: operation } },
  }));
  return { file, declaration };
}

test('authoring matrix agrees with OpenAPI ingestion and simulation for all 50 cases', async (t) => {
  let count = 0;
  for (const [i, variant] of matrix.variants.entries()) {
    const { file } = await fixture(t, variant.approval);
    const { report, capabilities } = await inspectOpenApiFile(file);
    assert.equal(report.valid, true);
    assert.deepEqual(report.diagnostics.map((d) => d.code), variant.warning ? [variant.warning] : []);
    for (const { args, expected } of matrix.cases) {
      const input = structuredClone(args);
      const result = simulateCapability(capabilities[0], input);
      assert.equal(result.decision, expected[i], variant.name + JSON.stringify(args));
      assert.deepEqual(input, args);
      assert.equal(result.business_authorization, 'not_evaluated');
      assert.equal(result.exposure.status, 'unknown');
      count++;
    }
  }
  assert.equal(count, 50);
});

test('published approval vectors also agree with simulation without authorizing business execution', async (t) => {
  const corpus = await readJson('../conformance/v1/vectors.json');
  for (const { kind, id, input, expected } of corpus.vectors) {
    if (kind !== 'approval') continue;
    const { file } = await fixture(t, input.declaration.approval, input.parameter_schema, input.declaration);
    const { capabilities, report } = await inspectOpenApiFile(file);
    assert.equal(report.valid, true, id);
    const result = simulateCapability(capabilities[0], input.args);
    assert.equal(result.decision, expected.decision === 'allow' ? 'no_approval_intent' : expected.decision, id);
  }
});

test('condition shapes fail identically in standalone Schema and the validator with stable diagnostics', async (t) => {
  const invalid = [
    ...['>', '>=', '<', '<=', '==', '!=', 'contains', 'in'].map((op) => [
      { op }, 'approval_condition_value_missing',
    ]),
    ...['.amount', 'amount.', 'nested..amount'].map((param) => [
      { op: 'exists', param }, 'approval_condition_path_invalid',
    ]),
    [{ op: 'in', value: 1000 }, 'approval_condition_value_invalid'],
    [{ op: '>=', value: '1000' }, 'approval_condition_value_invalid'],
    [{ op: '<', value: null }, 'approval_condition_value_invalid'],
  ];
  for (const [rule, code] of invalid) {
    const { file, declaration } = await fixture(t, { when: [{ param: 'amount', ...rule }] });
    assert.equal(checkDeclaration(declaration), false, rule.op);
    const report = await validateOpenApiFile(file);
    assert.equal(report.valid, false);
    assert.deepEqual(report.diagnostics.map((d) => d.code), [code]);
  }
  for (const rule of [{ op: 'exists' }, { op: '==', value: null }, { op: 'in', value: [null, 2] }]) {
    const { file, declaration } = await fixture(t, { when: [{ param: 'amount', ...rule }] });
    assert.equal(checkDeclaration(declaration), true);
    assert.equal((await validateOpenApiFile(file)).valid, true);
  }
});

test('exists still resolves local references, including the final property', async (t) => {
  const schema = { type: 'object', properties: { amount: { $ref: '#/components/schemas/Missing' } } };
  const { file } = await fixture(t, { when: [{ op: 'exists', param: 'amount' }] }, schema);
  const report = await validateOpenApiFile(file);
  assert.equal(report.valid, false);
  assert.equal(report.diagnostics[0].code, 'reference_unresolved');
});

test('typo warnings use exact pointers and ignore future metadata, example objects and comparison data', async (t) => {
  const { file } = await fixture(t, {
    requird: true,
    when: [{ param: 'priority', op: '==', value: 'urgent', lable: 'Priority', future: 1 }],
  }, undefined, {
    'x-owner': 'operations', future: { requried: true },
    subject: { Required: true }, audit: { sensitve: true },
    guidance: { examples: [{ requried: true }] },
  });
  const report = await validateOpenApiFile(file);
  assert.equal(report.valid, true);
  assert.equal(report.warnings, 4);
  const pointers = report.diagnostics.map((d) => d.path.split('/x-agent-capability/')[1]);
  assert.deepEqual(pointers.sort(), [
    'approval/requird', 'approval/when/0/lable', 'audit/sensitve', 'subject/Required',
  ]);
  assert.ok(report.diagnostics.every((d) => d.code === 'acc_field_possible_typo'));
});

test('all comparisons distinguish missing paths, nullable inputs and valid falsey values', () => {
  const decision = (op, value, args) => evaluateApproval({ when: [{ param: 'nested.a', op, value }] }, args);
  for (const op of ['>', '>=', '<', '<=', '==', '!=', 'contains', 'in']) {
    const result = decision(op, op === 'in' ? [0] : 0, {});
    assert.equal(result.decision, 'indeterminate', op);
    assert.equal(result.unresolved[0].reason, 'missing');
  }
  const nil = { nested: { a: null } };
  for (const op of ['>', '>=', '<', '<=', 'contains']) {
    assert.equal(decision(op, 0, nil).decision, 'indeterminate');
  }
  assert.equal(decision('in', [null], nil).decision, 'approval_required');
  assert.equal(decision('==', null, nil).decision, 'approval_required');
  assert.equal(decision('!=', null, nil).decision, 'no_approval_intent');
  assert.equal(decision('exists', undefined, nil).decision, 'no_approval_intent');
  for (const a of [0, false, '']) {
    assert.equal(decision('exists', undefined, { nested: { a } }).decision, 'approval_required');
  }
  const inherited = Object.create({ a: 1 });
  assert.equal(decision('exists', undefined, { nested: inherited }).decision, 'no_approval_intent');
});

test('boundary values and incomplete conditions cannot weaken unconditional approval', () => {
  const check = (op, amount) => evaluateApproval({ when: [{ param: 'amount', op, value: 1000 }] }, { amount });
  for (const [op, hits] of [['>', [2]], ['>=', [1, 2]], ['<', [0]], ['<=', [0, 1]]]) {
    for (const [i, amount] of [999, 1000, 1001].entries()) {
      assert.equal(check(op, amount).decision, hits.includes(i) ? 'approval_required' : 'no_approval_intent');
    }
  }
  const approval = { required: true, when: [{ param: 'amount', op: '>', value: 1000 }] };
  const result = evaluateApproval(approval, {});
  assert.equal(result.decision, 'approval_required');
  assert.equal(result.unconditional, true);
  assert.equal(result.unresolved[0].reason, 'missing');
});

test('YAML non-JSON literals cannot silently change comparison outcomes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'acc-literals-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'approval.yaml');
  for (const [op, type, literal] of [
    ['>', 'number', '.inf'],
    ['==', 'number', '.NaN'],
    ['in', 'number', '[-.inf]'],
    ['contains', 'array', '{amount: .inf}'],
    ['==', 'object', '{items: [.nan]}'],
    ['==', 'array', '&circle [*circle]'],
  ]) {
    await writeFile(file, `openapi: 3.1.0
paths:
  /review:
    post:
      parameters:
        - name: field
          in: query
          schema: { type: ${type} }
      x-agent-capability:
        version: 1
        enabled: true
        scope: review.create
        approval:
          when:
            - param: field
              op: '${op}'
              value: ${literal}
`);
    const report = await validateOpenApiFile(file);
    assert.equal(report.valid, false, op);
    assert.equal(report.diagnostics[0].code, 'approval_condition_value_invalid', literal);
  }
});
