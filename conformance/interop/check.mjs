import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { authoringCases, observe, readJson } from '../../scripts/conformance-cases.mjs';
import { boundaryCases } from './boundary.mjs';
import { businessCases } from './business.mjs';

const mode = process.argv[2];
if (process.argv.length > 3 || ![undefined, '--json', '--requests', '--compare-stdin'].includes(mode)) {
  throw new Error('Usage: node conformance/interop/check.mjs [--json|--requests|--compare-stdin]');
}

const corpus = readJson('conformance/v1/vectors.json');
const groups = {
  published: corpus.vectors.map(({ id, kind, input, expected }) => ({
    id, kind, input,
    // Format 1 "allow" only means that this component has no approval intent.
    expected: expected.decision === 'allow' ? { decision: 'no_approval_intent' } : expected,
  })),
  authoring: authoringCases(),
  boundary: boundaryCases(),
  business: await businessCases(),
};
const cases = Object.values(groups).flat();
for (const [name, items] of Object.entries(groups)) assert.ok(items.length, 'Empty group ' + name);
assert.equal(new Set(cases.map((c) => c.id)).size, cases.length, 'Duplicate case ID');

// Pass neither identifiers nor expected answers to either implementation.
const requests = cases.map(({ kind, input }) => ({ kind, input }));
function runPython() {
  const policy = fileURLToPath(new URL('policy.py', import.meta.url));
  const result = spawnSync('python3', ['-I', '-B', policy], {
    input: JSON.stringify(requests), encoding: 'utf8', timeout: 15000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Python evaluation failed: ' + result.stderr.trim());
  return JSON.parse(result.stdout);
}

function compare(label, observed) {
  if (!Array.isArray(observed) || observed.length !== cases.length) {
    const error = { error: 'result_count_mismatch', implementation: label,
      expected: cases.length, received: Array.isArray(observed) ? observed.length : null };
    if (mode) console.log(JSON.stringify(error));
    else console.error(JSON.stringify(error));
    process.exitCode = 1;
    return;
  }
  const javascript = requests.map(observe);
  const failures = [];
  for (const [i, { id, expected }] of cases.entries()) {
    if (!isDeepStrictEqual(javascript[i], expected) || !isDeepStrictEqual(observed[i], expected)) {
      failures.push({ id, expected, javascript: javascript[i], [label]: observed[i] });
    }
  }

  const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const corpusPath = new URL('../v1/vectors.json', import.meta.url);
  const counts = Object.fromEntries(Object.entries(groups).map(([name, items]) => [name, items.length]));
  const report = {
    corpus_release: corpus.specification_release, counts, total: cases.length, failures,
    sha256: {
      corpus: sha256(readFileSync(corpusPath)),
      cases: sha256(JSON.stringify(cases)),
      expected: sha256(JSON.stringify(cases.map((c) => c.expected))),
      javascript: sha256(JSON.stringify(javascript)),
      [label]: sha256(JSON.stringify(observed)),
    },
  };

  if (mode) console.log(JSON.stringify(report, null, 2));
  else {
    for (const [name, count] of Object.entries(counts)) console.log(name + ': ' + count);
    for (const failure of failures) console.error(JSON.stringify(failure));
    console.log('JavaScript / Python / expected: ' + (cases.length - failures.length) + '/' + cases.length + ' matched');
  }
  if (failures.length) process.exitCode = 1;
}

if (mode === '--requests') console.log(JSON.stringify(requests));
else if (mode === '--compare-stdin') {
  let responses;
  try {
    responses = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    console.log(JSON.stringify({ error: 'invalid_observations_json' }));
    process.exitCode = 1;
  }
  if (responses !== undefined) compare('candidate', responses);
} else compare('python', runPython());
