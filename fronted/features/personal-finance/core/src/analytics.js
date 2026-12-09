import { formatLocalDate } from './date.js';
import { sortCategoriesOtherLast } from './category.js';

export const ANALYTICS_PERIOD = Object.freeze({
  WEEK: 'week',
  MONTH: 'month',
  ALL: 'all'
});

export const ANALYTICS_ALL_TIME_START_DATE = '1970-01-01';
const MAX_FILLED_ANALYTICS_DAYS = 366;

const startOfWeek = (date) => {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const mondayOffset = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - mondayOffset);
  return result;
};

export const buildAnalyticsRange = (period, referenceDate = new Date(), periodOffset = 0) => {
  const today = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  if (period === ANALYTICS_PERIOD.ALL) {
    return {
      startDate: ANALYTICS_ALL_TIME_START_DATE,
      endDate: formatLocalDate(today)
    };
  }

  // The current period ends today; historical periods cover their complete week or month.
  const safeOffset = Math.min(0, Math.trunc(periodOffset));
  const start = period === ANALYTICS_PERIOD.MONTH
    ? new Date(today.getFullYear(), today.getMonth() + safeOffset, 1)
    : startOfWeek(new Date(today.getFullYear(), today.getMonth(), today.getDate() + safeOffset * 7));
  const end = safeOffset === 0
    ? today
    : period === ANALYTICS_PERIOD.MONTH
      ? new Date(start.getFullYear(), start.getMonth() + 1, 0)
      : new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return {
    startDate: formatLocalDate(start),
    endDate: formatLocalDate(end)
  };
};

const parseDate = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const daysInRange = (startDate, endDate) => {
  if (!startDate || !endDate) return 1;
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  return Math.max(1, Math.round((end - start) / 86400000) + 1);
};

const fillDaysInRange = (days, startDate, endDate) => {
  if (!startDate || !endDate) return days;
  // Never materialize multi-year empty day arrays (e.g. if an all-time payload is paired with a bounded period).
  if (startDate === ANALYTICS_ALL_TIME_START_DATE || daysInRange(startDate, endDate) > MAX_FILLED_ANALYTICS_DAYS) {
    return days;
  }
  const values = new Map(days.map((day) => [day.date, day]));
  const result = [];
  const cursor = parseDate(startDate);
  const end = parseDate(endDate);
  while (cursor <= end) {
    const date = formatLocalDate(cursor);
    result.push(values.get(date) || { date, amountCents: 0, expenseCount: 0 });
    cursor.setDate(cursor.getDate() + 1);
  }
  return result;
};

export const buildAnalyticsView = (dashboard, period) => {
  const recordedDays = dashboard?.days || [];
  // All-time analysis keeps actual data points only instead of materializing decades of empty days.
  const days = period === ANALYTICS_PERIOD.ALL
    ? recordedDays
    : fillDaysInRange(recordedDays, dashboard?.startDate, dashboard?.endDate);
  const totalAmountCents = Number(dashboard?.totalAmountCents || 0);
  let activeDayCount = 0;
  let maxAmountCents = 0;
  for (const day of days) {
    const amountCents = Number(day.amountCents || 0);
    if (amountCents > 0) activeDayCount += 1;
    if (amountCents > maxAmountCents) maxAmountCents = amountCents;
  }
  const dayCount = period === ANALYTICS_PERIOD.ALL && recordedDays.length
    ? daysInRange(recordedDays[0].date, dashboard?.endDate)
    : daysInRange(dashboard?.startDate, dashboard?.endDate);
  return {
    period,
    totalAmountCents,
    expenseCount: Number(dashboard?.expenseCount || 0),
    activeDayCount,
    averageAmountCents: Math.round(totalAmountCents / dayCount),
    maxAmountCents,
    days,
    categoryTotals: sortCategoriesOtherLast(dashboard?.categoryTotals || []).map((category) => ({
      ...category,
      sharePercent: totalAmountCents > 0 ? Math.round((category.amountCents / totalAmountCents) * 100) : 0
    }))
  };
};
