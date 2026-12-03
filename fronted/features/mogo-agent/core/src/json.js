export const formatJsonForDisplay = rawJson => {
  if (typeof rawJson !== 'string') return '';
  try {
    return JSON.stringify(JSON.parse(rawJson), null, 2);
  } catch {
    return rawJson;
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
