// A single insertion, deletion, substitution or adjacent transposition.
// Limit work on arbitrary extension names, and never turn a guess into policy.
function similar(key, name) {
  if (Math.abs(key.length - name.length) > 1) return false;
  const left = key.toLowerCase();
  let i = 0;
  while (i < left.length && left[i] === name[i]) i++;
  if (left.length < name.length) return left.slice(i) === name.slice(i + 1);
  if (left.length > name.length) return left.slice(i + 1) === name.slice(i);
  return left.slice(i + 1) === name.slice(i + 1)
    || (left[i] === name[i + 1] && left[i + 1] === name[i]
      && left.slice(i + 2) === name.slice(i + 2));
}

export function checkFieldNames(value, schema, warn, path = []) {
  if (Array.isArray(value) && schema.items?.properties) {
    value.forEach((item, i) => checkFieldNames(item, schema.items, warn, [...path, i]));
    return;
  }
  if (!schema.properties || !value || typeof value !== 'object' || Array.isArray(value)) return;
  for (const [key, field] of Object.entries(value)) {
    if (Object.hasOwn(schema.properties, key)) {
      checkFieldNames(field, schema.properties[key], warn, [...path, key]);
    } else if (!key.startsWith('x-') && key.length > 1) {
      const suggestions = Object.keys(schema.properties).filter((name) => similar(key, name));
      if (suggestions.length === 1) warn([...path, key], suggestions[0]);
    }
  }
}
