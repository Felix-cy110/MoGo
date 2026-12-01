const twoDigits = value => String(value).padStart(2, '0');

export const formatAgentLogDate = (date = new Date()) => [
  date.getFullYear(),
  twoDigits(date.getMonth() + 1),
  twoDigits(date.getDate()),
].join('-');
