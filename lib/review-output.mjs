const unset = (value) => value ?? 'unset';

function conditionLabel(condition) {
  if (condition.op === 'exists') return `${condition.param} exists`;
  const value = condition.operand ? `<${condition.operand}>` : JSON.stringify(condition.value);
  return `${condition.param} ${condition.op} ${value}`;
}

function explanation(item) {
  const { execution, approval, risk, inputs } = item;
  const state = item.enabled ? 'enabled' : 'disabled';
  const id = item.operationId ? ` (${item.operationId})` : '';
  const lines = [
    `${item.operation}${id}  [${state}]  ${item.scope}`,
    `  Risk: ${risk.level} from ${risk.source}`,
    `  Trusted subject required: ${unset(item.subject_required)} | Sensitive audit: ${unset(item.audit_sensitive)}`,
    `  Approval intent: ${approval.mode}`,
  ];
  for (const [i, rule] of approval.when.entries()) {
    const suffix = approval.mode === 'always' ? ' (cannot waive approval)' : '';
    lines.push(`    [${i}] ${conditionLabel(rule)}${suffix}`);
  }
  const hints = [`readonly=${unset(execution.readonly)}`, `idempotent=${unset(execution.idempotent)}`];
  if (execution.timeout_ms) hints.push(`timeout=${execution.timeout_ms}ms`);
  const limit = execution.rate_limit;
  if (limit) hints.push(`rate=${limit.count}/${limit.window}`);
  lines.push(`  Execution: ${hints.join(', ')}`);
  const args = inputs.parameters.map((p) => `${p.in} ${p.name}${p.required ? '' : '?'}`);
  if (inputs.body_required !== null) {
    const fields = inputs.body_properties.map((name) =>
      inputs.required_properties.includes(name) ? name : name + '?');
    const detail = fields.length ? ` (${fields.join(', ')})` : '';
    args.push((inputs.body_required ? 'JSON body' : 'JSON body?') + detail);
  }
  if (args.length) lines.push(`  Inputs: ${args.join(', ')}`);
  if (item.effect_review) {
    const { status, effect, findings } = item.effect_review;
    const summary = effect
      ? `${effect.kinds.join(' + ')} / ${effect.target} / ${effect.cardinality} / ${effect.data} / ${effect.reversibility}`
      : status;
    lines.push(`  Experimental effects: ${summary}`);
    for (const finding of findings) lines.push(`  REVIEW [${finding.code}] ${finding.message}`);
  }
  if (item.guidance_fields.length) lines.push(`  Guidance: ${item.guidance_fields.join(', ')}`);
  return lines;
}

function simulation(result) {
  const { exposure, risk } = result;
  const reasons = exposure.reasons.length ? ` (${exposure.reasons.join(', ')})` : '';
  const lines = [
    `${result.operation}  ${result.scope}`,
    `  Exposure: ${exposure.status}${reasons}`,
    `  Risk: ${risk.level} from ${risk.source}`,
    `  Decision: ${result.decision}`,
  ];
  if (result.unconditional) lines.push('  Unconditional approval required');
  if (result.matched?.length) lines.push(`  Matched condition indexes: ${result.matched.join(', ')}`);
  for (const { index, param, reason } of result.unresolved ?? []) {
    lines.push(`  Unresolved condition [${index}]: ${param} (${reason})`);
  }
  for (const error of result.errors ?? []) {
    lines.push(`  Invalid argument at ${error.location} (${error.keyword})`);
  }
  lines.push('  Business authorization not evaluated. No operation was invoked.');
  return lines;
}

export function formatReview(output) {
  const lines = [];
  for (const report of output.reports) {
    for (const item of report.diagnostics) {
      lines.push(`${item.severity.toUpperCase()} [${item.code}] ${item.file} ${item.path} ${item.message}`);
    }
  }
  if (output.error) lines.push(`ERROR [${output.error.code}] ${output.error.message}`);
  if (output.capabilities) {
    if (!output.capabilities.length) lines.push('No ACC declarations.');
    for (const item of output.capabilities) lines.push(...explanation(item));
  }
  if (output.changes) {
    lines.push(`${output.changes.length} change(s), ${output.review_count} for review`);
    for (const change of output.changes) {
      lines.push(`${change.review ? 'REVIEW' : 'INFO'} [${change.code}] ${change.operation}  ${change.message}`);
    }
  }
  if (output.simulation) lines.push(...simulation(output.simulation));
  return lines.join('\n');
}
