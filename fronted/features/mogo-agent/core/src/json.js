export const formatJsonForDisplay = rawJson => {
  if (typeof rawJson !== 'string') return '';
  try {
    return JSON.stringify(JSON.parse(rawJson), null, 2);
  } catch {
    return rawJson;
  }
};
