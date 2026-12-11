import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ANALYTICS_PERIOD,
  buildAnalyticsRange,
  buildAnalyticsView,
  buildCategoryTrendDays,
  resolveApiErrorMessageKey,
  resolveSelectedAnalyticsCategory
} from '@mogo/personal-finance-core';

export const useFinanceAnalytics = ({ api, referenceDate = new Date() }) => {
  const [period, setPeriod] = useState(ANALYTICS_PERIOD.WEEK);
  const [periodOffset, setPeriodOffset] = useState(0);
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [dashboardState, setDashboardState] = useState({ key: null, data: null });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const requestIdRef = useRef(0);
  const referenceKey = `${referenceDate.getFullYear()}-${referenceDate.getMonth()}-${referenceDate.getDate()}`;
  const range = useMemo(
    () => buildAnalyticsRange(period, referenceDate, periodOffset),
    [period, periodOffset, referenceKey]
  );
  const rangeKey = `${period}:${range.startDate}:${range.endDate}`;

  const selectPeriod = useCallback((nextPeriod) => {
    if (nextPeriod === period && periodOffset === 0) return;
    setLoading(true);
    setFeedback(null);
    setDashboardState({ key: null, data: null });
    setPeriod(nextPeriod);
    setPeriodOffset(0);
  }, [period, periodOffset]);

  const showPreviousPeriod = useCallback(() => {
    if (period === ANALYTICS_PERIOD.ALL) return;
    setLoading(true);
    setFeedback(null);
    setDashboardState({ key: null, data: null });
    setPeriodOffset((value) => value - 1);
  }, [period]);

  const showNextPeriod = useCallback(() => {
    if (period === ANALYTICS_PERIOD.ALL || periodOffset >= 0) return;
    setLoading(true);
    setFeedback(null);
    setDashboardState({ key: null, data: null });
    setPeriodOffset((value) => Math.min(0, value + 1));
  }, [period, periodOffset]);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setFeedback(null);
    try {
      const nextDashboard = await api.getAnalytics(range.startDate, range.endDate);
      if (requestId !== requestIdRef.current) return;
      setDashboardState({ key: rangeKey, data: nextDashboard });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setFeedback({ type: 'error', key: resolveApiErrorMessageKey(error.code) });
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [api, range.endDate, range.startDate, rangeKey]);

  useEffect(() => {
    refresh();
    return () => {
      requestIdRef.current += 1;
    };
  }, [refresh]);

  const dashboard = dashboardState.key === rangeKey ? dashboardState.data : null;
  const view = useMemo(() => buildAnalyticsView(dashboard, period), [dashboard, period]);
  const selectedCategory = useMemo(
    () => resolveSelectedAnalyticsCategory(dashboard, view, selectedCategoryId),
    [dashboard, view, selectedCategoryId]
  );
  const activeCategoryId = selectedCategory?.categoryId ?? null;
  const trendDays = useMemo(
    () => buildCategoryTrendDays(dashboard, view, activeCategoryId),
    [dashboard, view, activeCategoryId]
  );

  useEffect(() => {
    if (!loading && dashboard && selectedCategoryId !== null && !selectedCategory) {
      setSelectedCategoryId(null);
    }
  }, [loading, dashboard, selectedCategoryId, selectedCategory]);

  const toggleCategory = useCallback((categoryId) => {
    setSelectedCategoryId((current) => (current === categoryId ? null : categoryId));
  }, []);

  const clearSelectedCategory = useCallback(() => {
    setSelectedCategoryId(null);
  }, []);

  return {
    period,
    setPeriod: selectPeriod,
    periodOffset,
    canShowPreviousPeriod: period !== ANALYTICS_PERIOD.ALL,
    canShowNextPeriod: period !== ANALYTICS_PERIOD.ALL && periodOffset < 0,
    showPreviousPeriod,
    showNextPeriod,
    range,
    dashboard,
    view,
    selectedCategoryId: activeCategoryId,
    selectedCategory,
    trendDays,
    canFilterByCategory: Array.isArray(dashboard?.categoryDays),
    toggleCategory,
    clearSelectedCategory,
    loading,
    feedback,
    refresh
  };
};
