import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { assessExposure, evaluateApproval, resolveRisk } from '../lib/semantics.mjs';

const root = resolve(import.meta.dirname, '..');
export const readJson = (path) => JSON.parse(readFileSync(resolve(root, path), 'utf8'), (_, item) => {
  if (typeof item === 'number' && !Number.isFinite(item)) throw new Error(`Non-finite number in ${path}`);
  return item;
});
const declarationSchema = readJson('schemas/acc.v1.schema.json');
const ajv = new Ajv2020({ allErrors: true, strict: false, strictNumbers: true, ownProperties: true });
const validateDeclaration = ajv.compile(declarationSchema);

function schemaAtPath(schema, path) {
  let current = schema;
  for (const part of path.split('.')) {
    if (!current || typeof current !== 'object') return null;
    if (!current.properties || !Object.hasOwn(current.properties, part)) return null;
    current = current.properties[part];
  }
  return current && typeof current === 'object' ? current : null;
}

export function observe({ kind, input }) {
  const { declaration } = input;

  if (kind === 'declaration') {
    const valid = validateDeclaration(declaration);
    if (valid) return { valid: true };
    const hasUnsupportedIntegerVersion = Number.isInteger(declaration.version)
      && declaration.version !== declarationSchema.properties.version.const;
    return {
      valid: false,
      diagnostic: hasUnsupportedIntegerVersion ? 'unsupported_version' : 'invalid_declaration',
    };
  }

  if (!validateDeclaration(declaration)) {
    throw new Error(`runtime vector contains invalid declaration: ${ajv.errorsText(validateDeclaration.errors)}`);
  }

  if (kind === 'exposure') {
    return { exposed: assessExposure(declaration, input).status === 'eligible' };
  }

  if (kind === 'approval') {
    const parameterSchema = input.parameter_schema;
    const args = input.args ?? {};
    const validateArgs = ajv.compile(parameterSchema);
    if (!validateArgs(args)) return { decision: 'reject_invalid_arguments' };

    const when = declaration.approval?.when ?? [];
    for (const condition of when) {
      if (!schemaAtPath(parameterSchema, condition.param)) {
        throw new Error(`approval condition is not declared in parameter schema: ${condition.param}`);
      }
    }

    const { decision } = evaluateApproval(declaration.approval, args);
    return { decision };
  }

  if (kind === 'risk-default') {
    return { effective_risk: resolveRisk(declaration, input.http_method).level };
  }

  if (kind === 'audit-hint') {
    return { audit_sensitive: declaration.audit?.sensitive === true };
  }

  throw new Error(`unsupported conformance vector kind: ${kind}`);
}

export function authoringCases() {
  const matrix = readJson('conformance/authoring/approval.json');
  if (!matrix.cases.length || !matrix.variants.length) throw new Error('Empty approval matrix');
  return matrix.cases.flatMap(({ args, expected }, row) => {
    if (expected.length !== matrix.variants.length) throw new Error('Incomplete approval matrix');
    return matrix.variants.map(({ name, approval }, index) => ({
      id: `authoring-${row + 1}-${name.replaceAll(' ', '-')}`,
      kind: 'approval',
      input: {
        declaration: { version: 1, enabled: true, scope: 'refund.request.create', approval },
        parameter_schema: matrix.parameter_schema,
        args,
      },
      expected: { decision: expected[index] },
    }));
  });
}
