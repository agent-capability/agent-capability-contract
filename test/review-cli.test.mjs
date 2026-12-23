import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parse } from 'yaml';

const before = 'examples/review/before.yaml';
const after = 'examples/review/after.yaml';
const order = 'examples/openapi-order-service.yaml';
const refund = ['simulate', after, '--operation', 'requestRefund'];
const cli = 'bin/acc-validate.mjs';

function run(args, status = 0, input) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: new URL('../', import.meta.url),
    encoding: 'utf8', input, timeout: 15000,
  });
  assert.equal(result.status, status, result.stderr || result.stdout);
  if (status !== 2) assert.equal(result.stderr, '');
  return result;
}

function json(args, status, input) {
  const { stdout } = run([...args, '--format', 'json'], status, input);
  const result = JSON.parse(stdout);
  assert.equal(result.tool, 'acc');
  assert.equal(result.command, args[0]);
  assert.equal(result.valid, status !== 1);
  return result;
}

async function changed(t, edit) {
  const dir = await mkdtemp(join(tmpdir(), 'acc-cli-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const doc = parse(await readFile(new URL('../' + after, import.meta.url), 'utf8'));
  edit(doc.paths['/refunds/request'].post, doc);
  const file = join(dir, 'after.json');
  await writeFile(file, JSON.stringify(doc));
  return file;
}

test('explain exposes risk provenance and all modes including inactive operations', () => {
  const { capabilities } = json(['explain', order]);
  assert.equal(capabilities.length, 4);
  const disabled = capabilities.find((op) => op.operationId === 'listAuditLogs');
  assert.equal(disabled.enabled, false);
  const item = capabilities.find((op) => op.operationId === 'createRefund');
  assert.deepEqual(item.risk, { level: 'high', source: 'risk.level' });
  assert.deepEqual(item.approval, { mode: 'always', when: [{ param: 'amount', op: '>', value: 1000 }] });
  assert.equal(item.subject_required, true);
  assert.equal(item.execution.idempotent, true);
  assert.equal(item.audit_sensitive, true);
  const scoped = json(['explain', after, '--operation', 'GET /customers/{id}']);
  assert.deepEqual(scoped.capabilities[0].risk, { level: 'low', source: 'openapi.get' });
  assert.match(run(['explain', order, '--operation', 'createRefund']).stdout, /cannot waive approval/);
});

test('diff reports exact governance changes and optionally gates review', () => {
  const result = json(['diff', before, after]);
  assert.deepEqual(result.changes.map((c) => c.code), [
    'capability_added', 'scope_reused', 'risk_lowered', 'subject_required_changed', 'approval_required_changed',
  ]);
  assert.equal(result.review_count, 5);
  assert.deepEqual(json(['diff', before, before, '--fail-on-review']).changes, []);
  assert.equal(json(['diff', before, after, '--fail-on-review'], 1).review_count, 5);
  assert.match(run(['diff', before, after]).stdout, /REVIEW \[scope_reused\]/);
});

test('simulate uses exact operation references and never reports an authorization grant', () => {
  const args = JSON.stringify({ amount: 1000, priority: 'normal' });
  const normal = json([...refund, '--scope-allowed', 'true', '--args', args]).simulation;
  assert.equal(normal.decision, 'no_approval_intent');
  assert.equal(normal.business_authorization, 'not_evaluated');
  assert.equal(normal.exposure.status, 'eligible');
  const urgent = json(['simulate', after, '--operation', 'POST /refunds/request',
    '--args-file', '-'], 0, '{"priority":"urgent"}').simulation;
  assert.equal(urgent.decision, 'approval_required');
  assert.deepEqual(urgent.matched, [1]);
  assert.deepEqual(urgent.unresolved, [{ index: 0, param: 'amount', reason: 'missing' }]);
  assert.equal(urgent.exposure.status, 'unknown');
  const unknown = json([...refund, '--args', '{"priority":"normal","amount":null}'], 1);
  assert.equal(unknown.simulation.decision, 'indeterminate');
  assert.equal(unknown.simulation.unresolved[0].reason, 'null');
  assert.equal(unknown.reports[0].valid, true);
  assert.match(run([...refund, '--args', args]).stdout, /Business authorization not evaluated/);
});

test('simulate blocks disabled, denied or untrusted operations before approval', () => {
  for (const [options, reason] of [
    [['--operation', 'listAuditLogs'], 'disabled'],
    [['--operation', 'createRefund', '--scope-allowed', 'false'], 'scope_denied'],
    [['--operation', 'createRefund', '--trusted-subject', 'false'], 'subject_untrusted'],
  ]) {
    const { simulation } = json(['simulate', order, ...options]);
    assert.equal(simulation.decision, 'not_exposed');
    assert.equal(simulation.exposure.status, 'blocked');
    assert.ok(simulation.exposure.reasons.includes(reason));
    assert.ok(!Object.hasOwn(simulation, 'matched'));
  }
});

test('simulate checks the complete schema first and never echoes argument values', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'acc-json-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'args.json');
  const args = { amount: 25, order_id: 'private-order-value', reason: 'private-note' };
  await writeFile(file, JSON.stringify(args));
  const command = ['simulate', order, '--operation', 'createRefund'];
  const valid = json([...command, '--args-file', file]);
  assert.equal(valid.simulation.decision, 'approval_required');
  assert.equal(valid.simulation.unconditional, true);
  assert.doesNotMatch(JSON.stringify(valid), /private-/);
  for (const amount of ['25', -5]) {
    const result = json([...command, '--args', JSON.stringify({ ...args, amount })], 1);
    assert.equal(result.simulation.decision, 'reject_invalid_arguments');
    assert.doesNotMatch(JSON.stringify(result), /private-/);
  }
  const invalid = run([...command, '--args', '{"private-note":'], 2);
  assert.doesNotMatch(invalid.stdout + invalid.stderr, /private-note/);
});

test('typo warnings preserve forward compatibility and --strict stops comparisons', async (t) => {
  const file = await changed(t, (op) => {
    op['x-agent-capability'].approval = { requried: true };
    op['x-agent-capability'].future_hint = true;
  });
  const normal = run(['validate', file]);
  assert.match(normal.stdout, /WARNING \[acc_field_possible_typo\].*required/);
  assert.match(run([file, '--strict'], 1).stdout, /^FAIL /);
  const result = json(['diff', before, file, '--strict'], 1);
  assert.equal(result.reports[1].warnings, 1);
  assert.ok(!Object.hasOwn(result, 'changes'));
});

test('invalid documents and unmatched or ambiguous operations never produce a partial decision', async (t) => {
  const invalid = await changed(t, (op) => { delete op['x-agent-capability'].scope; });
  const duplicate = await changed(t, (op) => { op.operationId = 'readCustomer'; });
  const bad = json(['diff', before, invalid], 1);
  assert.ok(!Object.hasOwn(bad, 'changes'));
  assert.equal(json(['simulate', order], 1).error.code, 'operation_ambiguous');
  assert.equal(json(['simulate', duplicate, '--operation', 'readCustomer'], 1).error.code, 'operation_ambiguous');
  assert.equal(json(['explain', before, '--operation', 'notFound'], 1).error.code, 'operation_not_found');
  assert.equal(json(['simulate', before, '--operation', 'customer.read'], 1).error.code, 'operation_not_found');
});

test('invalid flag combinations and malformed simulation arguments exit 2', () => {
  for (const args of [
    ['diff', order], ['explain', order, '--args', '{}'], [...refund, '--args', '[]'],
    [...refund, '--args', '{}', '--args-file', '-'], [...refund, '--trusted-subject', 'yes'],
    [...refund, '--args', '{"amount":1e400}'], ['validate', before, '--fail-on-review'],
  ]) assert.match(run(args, 2).stderr, /Usage:/);
});

test('explain summarizes fields and requires opt-in for literal text comparisons', () => {
  const command = ['explain', after, '--operation', 'requestRefund'];
  const [summary] = json(command).capabilities;
  assert.deepEqual(summary.inputs.body_properties, ['amount', 'priority']);
  assert.deepEqual(summary.inputs.required_properties, ['priority']);
  assert.deepEqual(summary.approval.when[1], { param: 'priority', op: '==', operand: 'string' });
  assert.equal(json([...command, '--show-values']).capabilities[0].approval.when[1].value, 'urgent');
  assert.match(run([...command, '--show-values']).stdout, /priority == "urgent"/);
  assert.match(run([...refund, '--show-values'], 2).stderr, /Unknown option/);
});

test('effect review is opt-in and independent of strict validation', () => {
  const example = 'examples/effects/needs-review.yaml';
  const plain = json(['explain', example, '--strict']);
  assert.equal(plain.review_effects, undefined);
  assert.ok(plain.capabilities.every((item) => !Object.hasOwn(item, 'effect_review')));
  const opts = ['explain', example, '--strict', '--review-effects'];
  const result = json(opts);
  assert.equal(result.review_effects, true);
  assert.equal(result.review_count, 7);
  assert.equal(result.fail_on_review, false);
  const gated = json([...opts, '--operation', 'exportContacts', '--fail-on-review'], 1);
  assert.equal(gated.reports[0].valid, true);
  assert.equal(gated.review_count, 3);
  assert.deepEqual(gated.capabilities[0].risk, { level: 'low', source: 'openapi.get' });
  assert.deepEqual(gated.capabilities[0].effect_review.findings.map((f) => f.code),
    ['sensitive_read_default', 'bulk_risk', 'consequence_risk']);
  const good = json(['explain', 'examples/effects/contacts.yaml', '--review-effects', '--fail-on-review']);
  assert.equal(good.review_count, 0);
  assert.doesNotMatch(JSON.stringify(good), /A masked record|The caller receives/);
  assert.match(run(opts).stdout, /REVIEW \[sensitive_read_default\]/);
  for (const args of [['validate', example, '--review-effects'], ['simulate', example, '--review-effects'],
    ['explain', example, '--fail-on-review']]) run(args, 2);
});

test('effect metadata stays outside v1 and its prose is never printed', async (t) => {
  const preview = { kinds: ['request'], target: 'refund.request', data: 'internal',
    cardinality: 'single', reversibility: 'reversible', rationale: 'private rationale' };
  const withPreview = (value) => changed(t, (op) => { op['x-acc-effect-preview'] = value; });
  const single = await withPreview(preview);
  const bulk = await withPreview({ ...preview, cardinality: 'bulk' });
  const invalid = await withPreview({ ...preview, extra: 'private data' });
  const opts = ['--operation', 'requestRefund', '--review-effects', '--show-values'];
  const malformed = json(['explain', invalid, ...opts, '--fail-on-review'], 1);
  assert.equal(malformed.capabilities[0].effect_review.status, 'invalid');
  assert.doesNotMatch(JSON.stringify(malformed), /private/);
  assert.doesNotMatch(run(['explain', single, ...opts]).stdout, /private/);
  run(['validate', invalid, '--strict']);
  assert.deepEqual(json(['diff', single, bulk, '--fail-on-review']).changes, []);
  const diff = json(['diff', single, bulk, '--review-effects', '--fail-on-review'], 1);
  assert.equal(diff.review_count, 1);
  assert.equal(diff.changes[0].code, 'effect_changed');
  assert.deepEqual(diff.changes[0].fields, ['cardinality']);
  assert.doesNotMatch(JSON.stringify(diff), /private/);
});
