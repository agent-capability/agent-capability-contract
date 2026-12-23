import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import Ajv2020 from 'ajv/dist/2020.js';

const schema = new URL('../schemas/experimental/effect-preview.schema.json', import.meta.url);
let validate;
function valid(value) {
  validate ??= new Ajv2020({ ownProperties: true }).compile(JSON.parse(readFileSync(schema, 'utf8')));
  return validate(value);
}

// An advisory lens over already resolved v1 risk. No text matching, policy
// override, scope inference or changes to invocation decisions.
export function reviewEffects({ declaration, risk, method, effectPreview }) {
  const findings = [];
  const flag = (code, message) => findings.push({ code, message });
  const result = { status: 'absent', findings };
  if (effectPreview !== undefined) {
    if (valid(effectPreview)) {
      const { kinds, target, cardinality, data, reversibility, rationale } = effectPreview;
      result.status = 'present';
      result.effect = {
        kinds: [...kinds].sort(), target, cardinality, data, reversibility,
        has_rationale: Boolean(rationale?.trim()),
      };
    } else {
      result.status = 'invalid';
      const { instancePath, keyword } = validate.errors[0];
      flag('effect_invalid', `Check x-acc-effect-preview${instancePath} (${keyword}).`);
    }
  }
  const { kinds = [], cardinality, data, reversibility } = result.effect ?? {};
  const readonly = declaration.execution?.readonly;
  const reads = readonly === true || (readonly === undefined && method === 'GET')
    || kinds.includes('read') || kinds.includes('export');
  if (reads && (declaration.audit?.sensitive || data === 'sensitive') && !declaration.risk?.level) {
    flag('sensitive_read_default', 'Review the default risk for a read involving sensitive data.');
  }
  if (risk.level === 'high' && !declaration.approval?.required && !declaration.approval?.when?.length) {
    flag('high_without_approval', 'Confirm the absence of ACC approval rules for this high-risk operation.');
  }
  if (!result.effect) return result;
  if (data === 'sensitive' && !declaration.audit?.sensitive) {
    flag('sensitive_audit', 'Review logging and the missing sensitive audit hint.');
  }
  if (data === 'sensitive' && !declaration.subject?.required) {
    flag('sensitive_subject', 'Check why the operation does not require a trusted subject.');
  }
  if (cardinality === 'bulk' && risk.level !== 'high') {
    flag('bulk_risk', 'Review the maximum impact of one bulk invocation.');
  }
  if (risk.level !== 'high' && (reversibility === 'irreversible'
    || kinds.some((k) => ['transfer', 'delete', 'notify'].includes(k)))) {
    flag('consequence_risk', 'Review the rating for irreversible effects, transfers, deletion or external messages.');
  }
  const writes = kinds.some((k) => ['change', 'request', 'delete', 'transfer', 'notify'].includes(k));
  if (readonly === true && writes) {
    flag('readonly_conflict', 'Check execution.readonly against the declared business change or delivery.');
  }
  if (reversibility === 'not_applicable' && writes) {
    flag('reversibility_conflict', 'Describe whether the business change or delivery can be undone.');
  }
  if ([cardinality, data, reversibility].includes('unknown')) {
    flag('effect_unknown', 'Confirm the impact dimensions still marked unknown.');
  }
  return result;
}

// Compare metadata without exposing the rationale or any malformed value.
export function effectChange(before, after) {
  const from = before.effectPreview;
  const to = after.effectPreview;
  if (isDeepStrictEqual(from, to)) return null;
  if (to === undefined) return { code: 'effect_removed', message: 'Effect preview removed' };
  if (!valid(to)) return { code: 'effect_invalid', message: 'New effect preview is malformed' };
  if (from === undefined) return { code: 'effect_added', message: 'Effect preview added' };
  if (!valid(from)) return { code: 'effect_corrected', message: 'Malformed effect preview corrected' };
  const fields = Object.keys(validate.schema.properties).filter((field) =>
    field === 'kinds'
      ? !isDeepStrictEqual([...from.kinds].sort(), [...to.kinds].sort())
      : from[field] !== to[field]);
  if (!fields.length) return null;
  if (fields.length === 1 && fields[0] === 'rationale') {
    return { code: 'effect_rationale_changed', message: 'Effect rationale changed', fields };
  }
  return { code: 'effect_changed', message: `Effect preview changed (${fields.join(', ')})`, fields };
}
