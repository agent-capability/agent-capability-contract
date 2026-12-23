import { isDeepStrictEqual } from 'node:util';
import { effectChange } from './effects.mjs';

const riskOrder = ['low', 'medium', 'high'];
const operationKey = ({ method, path }) => `${method} ${path}`;
const rate = (limit) => limit && `${limit.count}/${limit.window}`;

// Only the outer ANY list and the members of "in" are unordered. Arrays
// inside a comparison value still use strict, ordered JSON equality.
function jsonKey(value) {
  return JSON.stringify(value, (_, item) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]));
  });
}

function approvalRules(approval) {
  const conditions = new Set();
  const labels = new Set();
  for (const { param, op, value, label } of approval?.when ?? []) {
    const operand = op === 'in' ? [...new Set(value.map(jsonKey))].sort() : value;
    const key = jsonKey([param, op, op === 'exists' ? null : operand]);
    conditions.add(key);
    if (label !== undefined) labels.add(jsonKey([key, label]));
  }
  return { conditions, labels };
}

function guidanceFields(guidance) {
  const { when_to_use, returns, examples, context } = guidance ?? {};
  return { when_to_use, returns, examples, context };
}

function scopeCounts(operations) {
  const counts = new Map();
  for (const { declaration } of operations) {
    if (declaration.enabled) counts.set(declaration.scope, (counts.get(declaration.scope) ?? 0) + 1);
  }
  return counts;
}

// Compare already validated operations. Neither scope nor operationId is
// a unique operation identity. Review flags are authoring heuristics only.
export function diffCapabilities(before, after) {
  const oldByKey = new Map(before.map((item) => [operationKey(item), item]));
  const newByKey = new Map(after.map((item) => [operationKey(item), item]));
  const oldScopes = scopeCounts(before);
  const newScopes = scopeCounts(after);
  const operations = new Set([...oldByKey.keys(), ...newByKey.keys()]);
  const changes = [];

  for (const operation of [...operations].sort()) {
    const previous = oldByKey.get(operation);
    const current = newByKey.get(operation);
    const from = previous?.declaration;
    const to = current?.declaration;
    const scope = to?.scope ?? from.scope;
    const add = (code, field, message, review, values = {}) => {
      changes.push({ operation, scope, code, field, message, review: Boolean(to?.enabled && review), ...values });
    };
    // Only pass public, scalar governance metadata to this helper. Omit
    // condition literals, free text and schemas from both report formats.
    const scalar = (code, field, a, b, review) => {
      if (a === b) return;
      add(code, field, `${field} changed from ${a ?? 'unset'} to ${b ?? 'unset'}`, review,
        { before: a ?? null, after: b ?? null });
    };

    if (!to) {
      add('capability_removed', 'declaration', `Declaration removed for scope ${from.scope}`, false);
      continue;
    }
    if (!from) {
      const state = to.enabled ? 'Enabled' : 'Disabled';
      add('capability_added', 'declaration',
        `${state} declaration added for scope ${to.scope} (${current.risk.level} risk)`, true);
    } else {
      scalar(to.enabled ? 'capability_enabled' : 'capability_disabled', 'enabled',
        from.enabled, to.enabled, true);
      scalar('scope_changed', 'scope', from.scope, to.scope, true);
    }
    if (to.enabled && (!from?.enabled || from.scope !== to.scope)
      && (oldScopes.has(to.scope) || newScopes.get(to.scope) > 1)) {
      add('scope_reused', 'scope', `Enabled operation reuses scope ${to.scope}`, true);
    }
    if (!from) continue;
    const effect = effectChange(previous, current);
    if (effect) {
      add(effect.code, 'x-acc-effect-preview', effect.message, effect.code !== 'effect_rationale_changed',
        { experimental: true, ...(effect.fields && { fields: effect.fields }) });
    }

    const lowered = riskOrder.indexOf(current.risk.level) < riskOrder.indexOf(previous.risk.level);
    scalar(lowered ? 'risk_lowered' : 'risk_raised', 'effective_risk',
      previous.risk.level, current.risk.level, lowered);
    scalar('risk_source_changed', 'risk_source', previous.risk.source, current.risk.source,
      previous.risk.source === 'risk.level');
    scalar('subject_required_changed', 'subject.required',
      from.subject?.required === true, to.subject?.required === true, from.subject?.required);
    scalar('approval_required_changed', 'approval.required',
      from.approval?.required === true, to.approval?.required === true, from.approval?.required);

    const oldRules = approvalRules(from.approval);
    const newRules = approvalRules(to.approval);
    const removed = [...oldRules.conditions].filter((key) => !newRules.conditions.has(key)).length;
    const added = [...newRules.conditions].filter((key) => !oldRules.conditions.has(key)).length;
    if (removed || added) {
      add('approval_conditions_changed', 'approval.when',
        `Approval conditions changed (${removed} removed, ${added} added)`,
        removed > 0 && !to.approval?.required);
    }
    if (from.approval?.prompt !== to.approval?.prompt || !isDeepStrictEqual(oldRules.labels, newRules.labels)) {
      add('approval_text_changed', 'approval', 'Approval prompt or label bindings changed', false);
    }
    scalar('audit_sensitive_changed', 'audit.sensitive',
      from.audit?.sensitive === true, to.audit?.sensitive === true, from.audit?.sensitive);

    const a = from.execution ?? {};
    const b = to.execution ?? {};
    scalar('readonly_changed', 'execution.readonly', a.readonly, b.readonly, b.readonly !== true);
    scalar('idempotent_changed', 'execution.idempotent', a.idempotent, b.idempotent, true);
    scalar('timeout_ms_changed', 'execution.timeout_ms', a.timeout_ms, b.timeout_ms,
      b.timeout_ms === undefined || b.timeout_ms > a.timeout_ms);
    scalar('rate_limit_changed', 'execution.rate_limit', rate(a.rate_limit), rate(b.rate_limit),
      a.rate_limit && (!b.rate_limit || a.rate_limit.window !== b.rate_limit.window
        || b.rate_limit.count > a.rate_limit.count));

    if (previous.operationId !== current.operationId) {
      add('operation_id_changed', 'operationId', 'Operation ID changed', false);
    }
    if (!isDeepStrictEqual(previous.inputSchema, current.inputSchema)) {
      add('input_schema_changed', 'input_schema', 'Bound input schema changed', true);
    }
    if (!isDeepStrictEqual(guidanceFields(from.guidance), guidanceFields(to.guidance))) {
      add('guidance_changed', 'guidance', 'Agent guidance changed', false);
    }
  }
  return changes;
}
