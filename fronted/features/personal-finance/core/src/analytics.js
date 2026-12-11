import { formatLocalDate } from './date.js';
import { sortCategoriesOtherLast } from './category.js';

export const ANALYTICS_PERIOD = Object.freeze({
  WEEK: 'week',
  MONTH: 'month',
  ALL: 'all'
});

const MAX_FILLED_ANALYTICS_DAYS = 366;
export const ANALYTICS_WINDOW_DAYS = Object.freeze({
  [ANALYTICS_PERIOD.WEEK]: 7,
  [ANALYTICS_PERIOD.MONTH]: 30,
  [ANALYTICS_PERIOD.ALL]: 365
});

export const buildAnalyticsRange = (period, referenceDate = new Date(), periodOffset = 0) => {
  const today = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const windowDays = ANALYTICS_WINDOW_DAYS[period] || ANALYTICS_WINDOW_DAYS[ANALYTICS_PERIOD.WEEK];
  // Weekly/monthly shift by contiguous 7/30-day windows; all-time covers the latest 365 days.
  const safeOffset = period === ANALYTICS_PERIOD.ALL ? 0 : Math.min(0, Math.trunc(periodOffset));
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + safeOffset * windowDays);
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (windowDays - 1));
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

const resolveEffectiveStartDate = (dashboard, recordedDays) => {
  const requestedStart = dashboard?.startDate;
  const endDate = dashboard?.endDate;
  if (!requestedStart || !endDate) return requestedStart;
  // Clamp to the ledger's earliest expense so shorter histories don't pad leading zero days or dilute daily averages.
  if (typeof dashboard?.earliestExpenseDate === 'string') {
    if (dashboard.earliestExpenseDate > requestedStart && dashboard.earliestExpenseDate <= endDate) {
      return dashboard.earliestExpenseDate;
    }
    return requestedStart;
  }
  if (dashboard?.earliestExpenseDate === null) return requestedStart;
  // Fallback for older native builds or fixtures that do not provide earliestExpenseDate.
  const firstRecorded = recordedDays[0]?.date;
  if (firstRecorded && firstRecorded > requestedStart && firstRecorded <= endDate) {
    return firstRecorded;
  }
  return requestedStart;
};

const fillDaysInRange = (days, startDate, endDate) => {
  if (!startDate || !endDate) return days;
  // Defensive guard against unexpectedly wide ranges.
  if (daysInRange(startDate, endDate) > MAX_FILLED_ANALYTICS_DAYS) {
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
  const startDate = resolveEffectiveStartDate(dashboard, recordedDays);
  const endDate = dashboard?.endDate;
  const days = fillDaysInRange(recordedDays, startDate, endDate);
  const totalAmountCents = Number(dashboard?.totalAmountCents || 0);
  let activeDayCount = 0;
  let maxAmountCents = 0;
  for (const day of days) {
    const amountCents = Number(day.amountCents || 0);
    if (amountCents > 0) activeDayCount += 1;
    if (amountCents > maxAmountCents) maxAmountCents = amountCents;
  }
  const dayCount = daysInRange(startDate, endDate);
  return {
    period,
    startDate: startDate || null,
    endDate: endDate || null,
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

export const resolveSelectedAnalyticsCategory = (dashboard, view, selectedCategoryId) => {
  if (selectedCategoryId == null || !Array.isArray(dashboard?.categoryDays)) return null;
  return view?.categoryTotals?.find((category) => category.categoryId === selectedCategoryId) || null;
};

export const buildCategoryTrendDays = (dashboard, view, selectedCategoryId) => {
  if (selectedCategoryId == null || !Array.isArray(dashboard?.categoryDays)) {
    return view?.days || [];
  }
  const entry = dashboard.categoryDays.find((item) => item.categoryId === selectedCategoryId);
  return fillDaysInRange(entry?.days || [], view?.startDate, view?.endDate);
};
