import { assessExposure, evaluateApproval } from './semantics.mjs';
import { validateArguments } from './inputs.mjs';
import { reviewEffects } from './effects.mjs';

export function operationName({ method, path }) {
  return `${method} ${path}`;
}

// Output a projection of the declaration. Never print invocation arguments,
// schema defaults, free-form prompts or examples. Comparison literals are opt-in for strings and objects.
function describeCondition({ param, op, value }, showValues) {
  const result = { param, op };
  if (op === 'exists') return result;
  if (showValues || value === null || ['boolean', 'number'].includes(typeof value)) {
    return { ...result, value };
  }
  return { ...result, operand: Array.isArray(value) ? `array[${value.length}]` : typeof value };
}

export function explainCapability(capability, { showValues = false } = {}) {
  const { operationId, declaration, risk, inputSchema } = capability;
  const { approval, execution, guidance } = declaration;
  const when = (approval?.when ?? []).map((rule) => describeCondition(rule, showValues));
  const bodySchema = inputSchema.body?.schema;
  const mode = approval?.required ? 'always' : when.length ? 'any' : 'none';
  return {
    operation: operationName(capability),
    operationId,
    enabled: declaration.enabled,
    scope: declaration.scope,
    risk,
    ...(Object.hasOwn(capability, 'effectPreview') && { effect_review: reviewEffects(capability) }),
    subject_required: declaration.subject?.required ?? null,
    approval: { mode, when },
    audit_sensitive: declaration.audit?.sensitive ?? null,
    execution: {
      readonly: execution?.readonly ?? null,
      idempotent: execution?.idempotent ?? null,
      timeout_ms: execution?.timeout_ms ?? null,
      rate_limit: execution?.rate_limit
        ? { count: execution.rate_limit.count, window: execution.rate_limit.window } : null,
    },
    guidance_fields: ['when_to_use', 'returns', 'examples', 'context']
      .filter((key) => guidance?.[key] !== undefined),
    inputs: {
      parameters: inputSchema.parameters.map(({ name, in: location, required }) => ({
        name, in: location, required,
      })),
      body_required: inputSchema.body?.required ?? null,
      body_properties: Object.keys(bodySchema?.properties ?? {}).sort(),
      required_properties: bodySchema?.required ?? [],
    },
  };
}

export function simulateCapability(capability, args, context = {}) {
  const { declaration, inputSchema, risk } = capability;
  const exposure = assessExposure(declaration, context);
  const result = {
    operation: operationName(capability),
    scope: declaration.scope,
    exposure,
    risk,
    business_authorization: 'not_evaluated',
  };
  if (exposure.status === 'blocked') return { ...result, decision: 'not_exposed' };
  const errors = validateArguments(inputSchema, args);
  if (errors.length) return { ...result, decision: 'reject_invalid_arguments', errors };
  return { ...result, ...evaluateApproval(declaration.approval, args) };
}
