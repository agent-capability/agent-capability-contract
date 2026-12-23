#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { validateOpenApiFile, inspectOpenApiFile } from '../lib/openapi-validator.mjs';
import { explainCapability, operationName, simulateCapability } from '../lib/review.mjs';
import { diffCapabilities } from '../lib/diff.mjs';
import { formatReview } from '../lib/review-output.mjs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const usage = `ACC OpenAPI authoring tools (offline)

Usage:
  acc-validate [validate] [options] <openapi-file...>
  acc validate <openapi-file...>
  acc explain <file> [--operation <id-or-"METHOD /path">] [--show-values]
              [--review-effects [--fail-on-review]]
  acc diff <before> <after> [--review-effects] [--fail-on-review]
  acc simulate <file> [--operation <id-or-"METHOD /path">]
               [--args <json-object> | --args-file <json-file|->]
               [--scope-allowed true|false] [--trusted-subject true|false]

Options:
  --format <human|json>  Output format (default: human)
  --strict               Treat warnings as failures
  --review-effects       Opt into experimental effect review in explain or diff
  --fail-on-review       Fail on review items in diff or explain --review-effects
  --show-values          Include condition literals in explain (trusted samples only)
  -h, --help             Show this help
  -v, --version          Show the package version

Simulation defaults to {}. Supply an operation for multi-operation documents.
Omitted policy inputs are unknown. No calls or business authorization checks.

Exit codes:
  0  Completed (never a grant of authority)
  1  Invalid document/arguments, indeterminate result or failed review gate
  2  Invalid command-line usage
`;

function failUsage(message) {
  process.stderr.write(`${message}\n\n${usage}`);
  process.exit(2);
}

function parseOptions(argv) {
  const commands = ['validate', 'explain', 'diff', 'simulate'];
  const command = commands.includes(argv[0]) ? argv.shift() : 'validate';
  const allowed = new Set(['--strict', '--format']);
  if (command === 'diff' || command === 'explain') {
    allowed.add('--fail-on-review');
    allowed.add('--review-effects');
  }
  if (command === 'explain') allowed.add('--show-values');
  if (command === 'explain' || command === 'simulate') allowed.add('--operation');
  if (command === 'simulate') {
    for (const name of ['--args', '--args-file', '--scope-allowed', '--trusted-subject']) allowed.add(name);
  }
  const files = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      files.push(...argv.slice(i + 1));
      break;
    }
    if (!arg.startsWith('-')) {
      files.push(arg);
      continue;
    }
    if (!allowed.has(arg)) failUsage(`Unknown option for ${command}: ${arg}`);
    if (Object.hasOwn(options, arg)) failUsage(`Duplicate option: ${arg}`);
    if (['--strict', '--fail-on-review', '--show-values', '--review-effects'].includes(arg)) {
      options[arg] = true;
      continue;
    }
    const value = argv[++i];
    if (!value || value.startsWith('--')) failUsage(`${arg} requires a value`);
    if (arg === '--format' && !['human', 'json'].includes(value)) failUsage('Expected human or json');
    if (arg === '--scope-allowed' || arg === '--trusted-subject') {
      if (!['true', 'false'].includes(value)) failUsage(`${arg} requires true or false`);
      options[arg] = value === 'true';
    } else options[arg] = value;
  }
  if (!files.length) failUsage('At least one OpenAPI file is required');
  if (command !== 'validate' && files.length !== (command === 'diff' ? 2 : 1)) {
    failUsage(`Wrong number of OpenAPI files for ${command}`);
  }
  if (options['--args'] && options['--args-file']) failUsage('Choose --args or --args-file');
  if (command === 'explain' && options['--fail-on-review'] && !options['--review-effects']) {
    failUsage('explain --fail-on-review requires --review-effects');
  }
  return { command, files, options };
}

function readArguments(options) {
  const file = options['--args-file'];
  let value;
  try {
    const json = file ? readFileSync(file === '-' ? 0 : file, 'utf8') : options['--args'] ?? '{}';
    value = JSON.parse(json, (_, item) => {
      if (typeof item === 'number' && !Number.isFinite(item)) throw new Error();
      return item;
    });
  } catch {
    failUsage('Cannot read simulation arguments as finite JSON');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) failUsage('Expected an argument object');
  return value;
}

function formatValidation({ reports, strict }) {
  const lines = [];
  for (const report of reports) {
    const passed = report.valid && (!strict || report.warnings === 0);
    lines.push(
      `${passed ? 'PASS' : 'FAIL'} ${report.file}: `
      + `${report.acc_declarations} ACC declaration(s), `
      + `${report.operations} operation(s), `
      + `${report.errors} error(s), ${report.warnings} warning(s)`,
    );
    for (const item of report.diagnostics) {
      lines.push(`  ${item.severity.toUpperCase()} [${item.code}] ${item.path} ${item.message}`);
    }
  }
  return lines.join('\n');
}

async function run({ command, files, options }) {
  const strict = Boolean(options['--strict']);
  const includeEffects = Boolean(options['--review-effects']);
  const gate = Boolean(options['--fail-on-review']);
  const args = command === 'simulate' ? readArguments(options) : null;
  const reports = [];
  const inputs = [];
  for (const file of files) {
    if (command === 'validate') reports.push(await validateOpenApiFile(file));
    else {
      const { report, capabilities } = await inspectOpenApiFile(file, { includeEffects });
      reports.push(report);
      inputs.push(capabilities);
    }
  }
  const valid = reports.every((report) => report.valid && (!strict || !report.warnings));
  if (command === 'validate') return { tool: 'acc-validate', version, valid, strict, reports };

  const output = { tool: 'acc', command, version, valid, strict, reports };
  if (includeEffects) output.review_effects = true;
  const fail = (code, message) => ({ ...output, valid: false, error: { code, message } });
  if (!valid) return output;
  if (command === 'diff') {
    const changes = diffCapabilities(inputs[0], inputs[1]);
    const reviewCount = changes.filter((change) => change.review).length;
    return { ...output, changes, review_count: reviewCount, fail_on_review: gate, valid: !gate || !reviewCount };
  }

  const selector = options['--operation'];
  const selected = selector ? inputs[0].filter((op) => (
    op.operationId === selector || operationName(op) === selector
  )) : inputs[0];
  if (selector || command === 'simulate') {
    if (!selected.length) return fail('operation_not_found', 'No matching ACC operation');
    if (selected.length > 1) {
      return fail('operation_ambiguous', 'Select exactly one operation with --operation "METHOD /path"');
    }
  }
  if (command === 'explain') {
    const showValues = options['--show-values'];
    const capabilities = selected.map((op) => explainCapability(op, { showValues }));
    if (!includeEffects) return { ...output, capabilities };
    const reviewCount = capabilities.reduce((n, item) => n + item.effect_review.findings.length, 0);
    return { ...output, capabilities, review_count: reviewCount, fail_on_review: gate, valid: !gate || !reviewCount };
  }
  try {
    const simulation = simulateCapability(selected[0], args, {
      scope_allowed: options['--scope-allowed'],
      trusted_subject: options['--trusted-subject'],
    });
    return { ...output, simulation, valid: !['indeterminate', 'reject_invalid_arguments'].includes(simulation.decision) };
  } catch {
    return fail('input_schema_unsupported', 'Cannot validate the selected input schema for simulation');
  }
}

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) process.stdout.write(usage);
else if (argv.includes('--version') || argv.includes('-v')) process.stdout.write(`${version}\n`);
else {
  const request = parseOptions(argv);
  const output = await run(request);
  const text = request.options['--format'] === 'json'
    ? JSON.stringify(output, null, 2)
    : request.command === 'validate' ? formatValidation(output) : formatReview(output);
  process.stdout.write(text + '\n');
  process.exitCode = output.valid ? 0 : 1;
}
