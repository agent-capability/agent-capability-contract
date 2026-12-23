import Ajv2020 from 'ajv/dist/2020.js';
import { sameJsonValue } from '../lib/semantics.mjs';
import { authoringCases, observe, readJson } from './conformance-cases.mjs';

const vectorSchema = readJson('conformance/v1/vectors.schema.json');
const corpus = readJson('conformance/v1/vectors.json');
const packageJson = readJson('package.json');

const ajv = new Ajv2020({ allErrors: true, strict: false, strictNumbers: true, ownProperties: true });
const validateCorpus = ajv.compile(vectorSchema);

if (!validateCorpus(corpus)) {
  throw new Error(`invalid conformance corpus: ${ajv.errorsText(validateCorpus.errors, { separator: '\n' })}`);
}

if (corpus.specification_release !== packageJson.version) {
  throw new Error(`conformance release ${corpus.specification_release} does not match package ${packageJson.version}`);
}

const ids = new Set();
for (const vector of corpus.vectors) {
  if (ids.has(vector.id)) throw new Error(`duplicate conformance vector id: ${vector.id}`);
  ids.add(vector.id);
}

const failures = [];
for (const vector of corpus.vectors) {
  try {
    const actual = observe(vector);
    // Format 1 uses "allow" only for the absence of ACC approval intent.
    if (actual.decision === 'no_approval_intent') actual.decision = 'allow';
    if (!sameJsonValue(actual, vector.expected)) {
      failures.push(`${vector.id}: expected ${JSON.stringify(vector.expected)}, got ${JSON.stringify(actual)}`);
    }
  } catch (error) {
    failures.push(`${vector.id}: ${error.message}`);
  }
}

if (failures.length) {
  console.error(failures.map((failure) => `- ${failure}`).join('\n'));
  process.exit(1);
}

console.log(`ACC v${corpus.specification_release} conformance corpus passed (${corpus.vectors.length} vectors)`);

// Keep candidate authoring cases separate from the published format 1
// corpus. In particular, "indeterminate" is a tool result under review.
const cases = authoringCases();
for (const item of cases) {
  const { decision } = observe(item);
  if (decision !== item.expected.decision) {
    throw new Error(`${item.id}: expected ${item.expected.decision}, got ${decision}`);
  }
}
console.log(`ACC authoring checks passed (${cases.length} cases outside the released corpus)`);
