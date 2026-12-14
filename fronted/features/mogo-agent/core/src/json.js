const DEFAULT_COLLAPSIBLE_JSON_FIELDS = Object.freeze({
  instructions: 'string',
  tools: 'array',
});

const formatEntries = selectedEntries => {
  if (!selectedEntries.length) return '';
  return JSON.stringify(Object.fromEntries(selectedEntries), null, 2)
    .split('\n')
    .slice(1, -1)
    .join('\n');
};

const parseJsonObject = rawJson => {
  if (typeof rawJson !== 'string') return null;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const matchesFieldType = (value, expectedType) => {
  if (expectedType === 'string') return typeof value === 'string';
  if (expectedType === 'array') return Array.isArray(value);
  return false;
};

const formatCollapsibleContent = (value, valueType) => {
  if (valueType === 'string') return value;
  if (!value.length) return '';
  return JSON.stringify(value, null, 2)
    .split('\n')
    .slice(1, -1)
    .map(line => (line.startsWith('  ') ? line.slice(2) : line))
    .join('\n');
};

export const formatJsonForDisplay = rawJson => {
  if (typeof rawJson !== 'string') return '';
  try {
    return JSON.stringify(JSON.parse(rawJson), null, 2);
  } catch {
    return rawJson;
  }
};

export const extractJsonStringFieldForDisplay = (rawJson, fieldName) => {
  if (typeof fieldName !== 'string' || !fieldName) return null;
  const parsed = parseJsonObject(rawJson);
  if (!parsed || !Object.hasOwn(parsed, fieldName) || typeof parsed[fieldName] !== 'string') {
    return null;
  }

  const entries = Object.entries(parsed);
  const fieldIndex = entries.findIndex(([key]) => key === fieldName);

  return {
    value: parsed[fieldName],
    fieldsBefore: formatEntries(entries.slice(0, fieldIndex)),
    fieldsAfter: formatEntries(entries.slice(fieldIndex + 1)),
  };
};

export const extractCollapsibleJsonSegmentsForDisplay = (
  rawJson,
  fieldTypes = DEFAULT_COLLAPSIBLE_JSON_FIELDS,
) => {
  if (!fieldTypes || typeof fieldTypes !== 'object') return null;
  const parsed = parseJsonObject(rawJson);
  if (!parsed) return null;

  const entries = Object.entries(parsed);
  const hasCollapsibleField = entries.some(
    ([key, value]) =>
      Object.hasOwn(fieldTypes, key) && matchesFieldType(value, fieldTypes[key]),
  );
  if (!hasCollapsibleField) return null;

  const segments = [];
  let pendingEntries = [];

  entries.forEach(([key, value], index) => {
    const hasTrailingComma = index < entries.length - 1;
    const isCollapsible =
      Object.hasOwn(fieldTypes, key) && matchesFieldType(value, fieldTypes[key]);

    if (!isCollapsible) {
      pendingEntries.push([key, value]);
      return;
    }

    if (pendingEntries.length) {
      segments.push({
        kind: 'json',
        text: formatEntries(pendingEntries),
        hasTrailingComma: true,
      });
      pendingEntries = [];
    }

    const valueType = fieldTypes[key];
    segments.push({
      kind: 'field',
      name: key,
      valueType,
      content: formatCollapsibleContent(value, valueType),
      hasTrailingComma,
    });
  });

  if (pendingEntries.length) {
    segments.push({
      kind: 'json',
      text: formatEntries(pendingEntries),
      hasTrailingComma: false,
    });
  }

  return segments;
};

export const formatPerformanceJsonForDisplay = performance => {
  if (!performance || typeof performance !== 'object') return '';

  const fixedNumbers = [];
  const formatted = JSON.stringify(performance, (key, value) => {
    if (key !== 'cache_hit_rate' || typeof value !== 'number' || !Number.isFinite(value)) {
      return value;
    }

    const marker = `__MOGO_FIXED_NUMBER_${fixedNumbers.length}__`;
    fixedNumbers.push([marker, value.toFixed(2)]);
    return marker;
  }, 2);

  return fixedNumbers.reduce(
    (result, [marker, value]) => result.replace(JSON.stringify(marker), value),
    formatted,
  );
};
