import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inspectOpenApiFile } from '../../lib/openapi-validator.mjs';
import { simulateCapability } from '../../lib/review.mjs';
import { readJson } from '../../scripts/conformance-cases.mjs';

const directory = new URL('../../examples/effects/', import.meta.url);

// These fixtures use either path/query parameters OR a required JSON object.
// Do not silently flatten mixed input locations or optional request bodies.
function boundSchema({ body, parameters }) {
  if (body) {
    assert.ok(body.required && !parameters.length && body.schema.type === 'object');
    return body.schema;
  }
  assert.equal(new Set(parameters.map((p) => p.name)).size, parameters.length);
  return {
    type: 'object',
    properties: Object.fromEntries(parameters.map((p) => [p.name, p.schema])),
    required: parameters.filter((p) => p.required).map((p) => p.name),
    additionalProperties: false,
  };
}

export async function businessCases() {
  const cases = [];
  const fixtures = readJson('conformance/interop/business.json');
  assert.deepEqual(readdirSync(directory).filter((f) => f.endsWith('.yaml')).sort(),
    Object.keys(fixtures).map((name) => name + '.yaml').sort());
  for (const [name, expected] of Object.entries(fixtures)) {
    const file = fileURLToPath(new URL(name + '.yaml', directory));
    const { report, capabilities } = await inspectOpenApiFile(file);
    assert.ok(report.valid && report.warnings === 0, name);
    assert.deepEqual(capabilities.map((op) => op.operationId).sort(), Object.keys(expected).sort());
    for (const capability of capabilities) {
      const { operationId, method, declaration, inputSchema } = capability;
      const { risk, audit_sensitive, exposed_without_subject, samples } = expected[operationId];
      const add = (suffix, kind, fields, result) => cases.push({
        id: [name, operationId, suffix].join('/'), kind, input: { declaration, ...fields }, expected: result,
      });
      add('risk', 'risk-default', { http_method: method }, { effective_risk: risk });
      add('audit', 'audit-hint', {}, { audit_sensitive });
      add('untrusted', 'exposure', { scope_allowed: true, trusted_subject: false },
        { exposed: exposed_without_subject });

      assert.equal(capability.risk.level, risk);
      assert.ok(samples.length);
      const parameter_schema = boundSchema(inputSchema);
      for (const [i, [args, decision]] of samples.entries()) {
        const context = { scope_allowed: true, trusted_subject: true };
        const simulation = simulateCapability(capability, args, context);
        assert.equal(simulation.exposure.status, 'eligible');
        assert.equal(simulation.decision, decision, [name, operationId, i].join('/'));
        add('sample-' + (i + 1), 'approval', { parameter_schema, args }, { decision });
      }
    }
  }
  return cases;
}
