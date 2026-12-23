import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { observe, readJson } from '../scripts/conformance-cases.mjs';

function run(mode, input, expectedStatus = 0) {
  const result = spawnSync(process.execPath, ['conformance/interop/check.mjs', mode], {
    cwd: new URL('../', import.meta.url), timeout: 15000, encoding: 'utf8',
    input: JSON.stringify(input),
  });
  assert.equal(result.status, expectedStatus, result.stderr || result.stdout);
  return result;
}

test('interoperability adapters receive only requests and must return every expected observation', () => {
  const requests = JSON.parse(run('--requests').stdout);
  assert.equal(requests.length, 163);
  for (const request of requests) {
    assert.deepEqual(Object.keys(request).sort(), ['input', 'kind']);
    assert.ok(!Object.hasOwn(request.input, 'expected'));
  }
  // No Python dependency for these transport checks. CI separately runs
  // both implementations using the very same request list.
  const observations = requests.map(observe);
  const report = JSON.parse(run('--compare-stdin', observations).stdout);
  assert.deepEqual(report.counts, { published: 48, authoring: 50, boundary: 14, business: 51 });
  assert.deepEqual(report.failures, []);
  assert.equal(report.sha256.candidate, report.sha256.expected);
  assert.match(report.sha256.corpus, /^[a-f0-9]{64}$/);

  const { vectors } = readJson('conformance/v1/vectors.json');
  const i = vectors.findIndex((v) => v.expected.decision === 'allow');
  assert.ok(i >= 0);
  observations[i] = { decision: 'approval_required' };
  const failed = JSON.parse(run('--compare-stdin', observations, 1).stdout);
  assert.deepEqual(failed.failures, [{
    id: vectors[i].id, expected: { decision: 'no_approval_intent' },
    javascript: { decision: 'no_approval_intent' }, candidate: { decision: 'approval_required' },
  }]);
  assert.deepEqual(JSON.parse(run('--compare-stdin', observations.slice(1), 1).stdout), {
    error: 'result_count_mismatch', implementation: 'candidate', expected: 163, received: 162,
  });
});
