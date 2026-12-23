// Shared by the offline authoring tools and the reference checks. Callers
// validate the declaration and the complete, typed input before evaluation.
export function resolveRisk(declaration, method) {
  if (declaration.risk?.level) return { level: declaration.risk.level, source: 'risk.level' };
  const readonly = declaration.execution?.readonly;
  if (readonly !== undefined) {
    return { level: readonly ? 'low' : 'medium', source: 'execution.readonly' };
  }
  return String(method).toUpperCase() === 'GET'
    ? { level: 'low', source: 'openapi.get' }
    : { level: 'medium', source: 'fallback' };
}

export function assessExposure(declaration, { scope_allowed, trusted_subject } = {}) {
  const blocked = [];
  const unknown = [];
  if (!declaration.enabled) blocked.push('disabled');
  if (!declaration.scope) blocked.push('missing_scope');
  if (scope_allowed === false) blocked.push('scope_denied');
  else if (scope_allowed !== true) unknown.push('scope_not_supplied');
  if (declaration.subject?.required) {
    if (trusted_subject === false) blocked.push('subject_untrusted');
    else if (trusted_subject !== true) unknown.push('subject_not_supplied');
  }
  if (blocked.length) return { status: 'blocked', reasons: blocked };
  if (unknown.length) return { status: 'unknown', reasons: unknown };
  return { status: 'eligible', reasons: [] };
}

function valueAtPath(args, path) {
  let current = args;
  for (const part of path.split('.')) {
    if (!current || typeof current !== 'object' || !Object.hasOwn(current, part)) return undefined;
    current = current[part];
  }
  return current;
}

export function sameJsonValue(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right)
      && left.length === right.length
      && left.every((item, i) => sameJsonValue(item, right[i]));
  }
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length
    && keys.every((key) => Object.hasOwn(right, key) && sameJsonValue(left[key], right[key]));
}

// A missing path is not a JSON value. Null *is* a JSON value for equality
// and membership when allowed by the input schema. See the draft on partial
// inputs for the tools' conservative handling of undefined comparisons.
function compare({ op, value }, actual) {
  if (op === 'exists') return actual !== undefined && actual !== null;
  if (actual === undefined) return undefined;
  switch (op) {
    case '==': return sameJsonValue(actual, value);
    case '!=': return !sameJsonValue(actual, value);
    case 'in': return value.some((item) => sameJsonValue(actual, item));
    case 'contains':
      if (typeof actual === 'string' && typeof value === 'string') return actual.includes(value);
      if (Array.isArray(actual)) return actual.some((item) => sameJsonValue(item, value));
      return undefined;
    case '>':
    case '>=':
    case '<':
    case '<=':
      if (!Number.isFinite(actual) || !Number.isFinite(value)) return undefined;
      if (op === '>') return actual > value;
      if (op === '>=') return actual >= value;
      if (op === '<') return actual < value;
      return actual <= value;
    default: throw new Error('Unsupported approval operator');
  }
}

export function evaluateApproval(approval, args) {
  const matched = [];
  const unresolved = [];
  const unconditional = approval?.required === true;
  for (const [index, condition] of (approval?.when ?? []).entries()) {
    const actual = valueAtPath(args, condition.param);
    const match = compare(condition, actual);
    if (match === true) matched.push(index);
    if (match === undefined) {
      const reason = actual === undefined ? 'missing' : actual === null ? 'null' : 'incompatible';
      unresolved.push({ index, param: condition.param, reason });
    }
  }
  const decision = unconditional || matched.length
    ? 'approval_required'
    : unresolved.length ? 'indeterminate' : 'no_approval_intent';
  return { decision, unconditional, matched, unresolved };
}
