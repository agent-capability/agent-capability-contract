import Ajv2020 from 'ajv/dist/2020.js';

// Visit schema positions only. A $ref inside a default, example or literal
// comparison value is data, not a request to read a file.
const schemaMaps = new Set(['properties', 'patternProperties', 'dependentSchemas']);
const schemaLists = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);
const schemas = new Set([
  'additionalProperties', 'unevaluatedProperties', 'propertyNames', 'items',
  'contains', 'unevaluatedItems', 'not', 'if', 'then', 'else',
]);
const annotations = new Set([
  'title', 'description', 'example', 'examples', 'externalDocs', 'xml', '$comment',
  '$defs', 'definitions', '$anchor',
]);

async function expandSchema({ filePath, value }, store, legacy, ancestors = new Set()) {
  if (typeof value === 'boolean') return value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected an input schema object or boolean');
  }
  if (ancestors.has(value)) throw new Error('Recursive input schemas cannot be expanded for review');
  const trail = new Set(ancestors).add(value);
  const expand = (child) => expandSchema({ filePath, value: child }, store, legacy, trail);
  const result = Object.create(null);
  for (const [key, field] of Object.entries(value)) {
    if (key === '$ref' || annotations.has(key) || key.startsWith('x-')) continue;
    if (['$id', '$dynamicRef', '$dynamicAnchor', '$recursiveRef', '$schema', '$async'].includes(key)) {
      throw new Error(`Input schema keyword ${key} requires a separate resolution context`);
    }
    if (schemaMaps.has(key)) {
      if (!field || typeof field !== 'object' || Array.isArray(field)) {
        throw new Error(`Input schema keyword ${key} must be an object`);
      }
      const entries = [];
      for (const [name, child] of Object.entries(field)) entries.push([name, await expand(child)]);
      result[key] = Object.fromEntries(entries);
    } else if (schemaLists.has(key)) {
      if (!Array.isArray(field)) throw new Error(`Input schema keyword ${key} must be an array`);
      result[key] = await Promise.all(field.map(expand));
    } else if (schemas.has(key)) {
      result[key] = await expand(field);
    } else if (Array.isArray(field) && (key === 'required' || key === 'type')) {
      result[key] = [...field].sort();
    } else {
      result[key] = field;
    }
  }
  if (value.$ref !== undefined) {
    if (legacy && Object.keys(result).length) {
      throw new Error('OpenAPI 3.0 reference siblings with constraints are ambiguous');
    }
    const target = await store.resolveReference(value.$ref, filePath);
    const resolved = await expandSchema(target, store, legacy, trail);
    return Object.keys(result).length ? { allOf: [resolved, result] } : resolved;
  }
  if (legacy) {
    // OpenAPI 3.0 encodes exclusivity as a boolean next to the bound.
    for (const [key, bound] of [['exclusiveMinimum', 'minimum'], ['exclusiveMaximum', 'maximum']]) {
      if (typeof result[key] !== 'boolean') continue;
      if (result[key]) {
        if (!Number.isFinite(result[bound])) throw new Error(`${key} requires ${bound}`);
        result[key] = result[bound];
        delete result[bound];
      } else delete result[key];
    }
  } else if (Object.hasOwn(result, 'nullable')) {
    throw new Error('Use a JSON Schema null type in OpenAPI 3.1 input schemas');
  }
  return result;
}

export async function normalizeInputs(inputs, store, openapiVersion) {
  const legacy = openapiVersion?.startsWith('3.0.');
  const normalize = async (input) => {
    const schema = await expandSchema(input.schema, store, legacy);
    if (!ajv.validateSchema(schema)) throw new Error('Invalid bound JSON Schema');
    return { ...input, schema };
  };
  const parameters = await Promise.all(inputs.parameters.map(normalize));
  parameters.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const body = inputs.body ? await normalize(inputs.body) : null;
  return { parameters, body };
}

const ajv = new Ajv2020({
  strict: false, strictSchema: true, strictNumbers: true, ownProperties: true,
  validateFormats: false, addUsedSchema: false, logger: false,
});

// Keep parameter locations separate from the request body for validation.
// Flattening schemas would break closed objects and conditional constraints.
export function validateArguments({ parameters, body }, args) {
  const errors = [];
  const names = new Set();
  const check = (schema, value, location) => {
    const validate = ajv.compile(schema);
    if (!validate(value)) {
      const { keyword, instancePath, params } = validate.errors[0];
      const missing = keyword === 'required' ? '/' + params.missingProperty : '';
      errors.push({ location: location + instancePath + missing, keyword });
    }
  };
  for (const parameter of parameters) {
    const { name, schema, required } = parameter;
    if (names.has(name)) throw new Error('Ambiguous input name');
    names.add(name);
    const location = `${parameter.in}/${name}`;
    if (Object.hasOwn(args, name)) check(schema, args[name], location);
    else if (required) errors.push({ location, keyword: 'required' });
  }
  const rest = Object.entries(args).filter(([name]) => !names.has(name));
  if (body && (rest.length || body.required)) {
    check(body.schema, Object.fromEntries(rest), 'body');
  } else if (!body && rest.length) {
    errors.push({ location: 'arguments', keyword: 'undeclared' });
  }
  return errors;
}
