export const formatJsonForDisplay = rawJson => {
  if (typeof rawJson !== 'string') return '';
  try {
    return JSON.stringify(JSON.parse(rawJson), null, 2);
  } catch {
    return rawJson;
  }
};

export const extractJsonStringFieldForDisplay = (rawJson, fieldName) => {
  if (typeof rawJson !== 'string' || typeof fieldName !== 'string' || !fieldName) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawJson);
    if (
      !parsed
      || Array.isArray(parsed)
      || typeof parsed !== 'object'
      || !Object.hasOwn(parsed, fieldName)
      || typeof parsed[fieldName] !== 'string'
    ) {
      return null;
    }

    const entries = Object.entries(parsed);
    const fieldIndex = entries.findIndex(([key]) => key === fieldName);
    const formatEntries = selectedEntries => {
      if (!selectedEntries.length) return '';
      return JSON.stringify(Object.fromEntries(selectedEntries), null, 2)
        .split('\n')
        .slice(1, -1)
        .join('\n');
    };

    return {
      value: parsed[fieldName],
      fieldsBefore: formatEntries(entries.slice(0, fieldIndex)),
      fieldsAfter: formatEntries(entries.slice(fieldIndex + 1)),
    };
  } catch {
    return null;
  }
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
