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
  const [cachedDashboards, setCachedDashboards] = useState({});
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const requestIdRef = useRef(0);
  const cacheRef = useRef({});
  const prefetchingRef = useRef(new Set());
  const mountedRef = useRef(true);
  const referenceDateRef = useRef(referenceDate);
  referenceDateRef.current = referenceDate;
  const referenceKey = `${referenceDate.getFullYear()}-${referenceDate.getMonth()}-${referenceDate.getDate()}`;
  const range = useMemo(
    () => buildAnalyticsRange(period, referenceDate, periodOffset),
    [period, periodOffset, referenceKey]
  );
  const rangeKey = `${period}:${range.startDate}:${range.endDate}`;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hasCachedRange = useCallback(
    (key) => Object.prototype.hasOwnProperty.call(cacheRef.current, key),
    []
  );

  const storeCachedDashboard = useCallback((key, data) => {
    cacheRef.current[key] = data;
    setCachedDashboards((prev) => (prev[key] === data ? prev : { ...prev, [key]: data }));
  }, []);

  const selectPeriod = useCallback((nextPeriod) => {
    if (nextPeriod === period && periodOffset === 0) return;
    const nextRange = buildAnalyticsRange(nextPeriod, referenceDateRef.current, 0);
    const nextKey = `${nextPeriod}:${nextRange.startDate}:${nextRange.endDate}`;
    setLoading(!hasCachedRange(nextKey));
    setFeedback(null);
    setPeriod(nextPeriod);
    setPeriodOffset(0);
  }, [hasCachedRange, period, periodOffset]);

  const showPreviousPeriod = useCallback(() => {
    if (period === ANALYTICS_PERIOD.ALL) return;
    const nextOffset = periodOffset - 1;
    const nextRange = buildAnalyticsRange(period, referenceDateRef.current, nextOffset);
    const nextKey = `${period}:${nextRange.startDate}:${nextRange.endDate}`;
    setLoading(!hasCachedRange(nextKey));
    setFeedback(null);
    setPeriodOffset(nextOffset);
  }, [hasCachedRange, period, periodOffset]);

  const showNextPeriod = useCallback(() => {
    if (period === ANALYTICS_PERIOD.ALL || periodOffset >= 0) return;
    const nextOffset = Math.min(0, periodOffset + 1);
    const nextRange = buildAnalyticsRange(period, referenceDateRef.current, nextOffset);
    const nextKey = `${period}:${nextRange.startDate}:${nextRange.endDate}`;
    setLoading(!hasCachedRange(nextKey));
    setFeedback(null);
    setPeriodOffset(nextOffset);
  }, [hasCachedRange, period, periodOffset]);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    const hasCached = hasCachedRange(rangeKey);
    setLoading(!hasCached);
    setFeedback(null);
    try {
      const nextDashboard = await api.getAnalytics(range.startDate, range.endDate);
      if (requestId !== requestIdRef.current || !mountedRef.current) return;
      storeCachedDashboard(rangeKey, nextDashboard);
    } catch (error) {
      if (requestId !== requestIdRef.current || !mountedRef.current) return;
      if (!hasCached) {
        setFeedback({ type: 'error', key: resolveApiErrorMessageKey(error.code) });
      }
    } finally {
      if (requestId === requestIdRef.current && mountedRef.current) setLoading(false);
    }
  }, [api, hasCachedRange, range.endDate, range.startDate, rangeKey, storeCachedDashboard]);

  const prefetchPeriod = useCallback(async (targetPeriod) => {
    const targetRange = buildAnalyticsRange(targetPeriod, referenceDateRef.current, 0);
    const targetKey = `${targetPeriod}:${targetRange.startDate}:${targetRange.endDate}`;
    if (hasCachedRange(targetKey) || prefetchingRef.current.has(targetKey)) return;
    prefetchingRef.current.add(targetKey);
    try {
      const nextDashboard = await api.getAnalytics(targetRange.startDate, targetRange.endDate);
      if (!mountedRef.current) return;
      storeCachedDashboard(targetKey, nextDashboard);
    } catch {
      // Prefetch failures stay silent; active navigation triggers full error feedback if needed.
    } finally {
      prefetchingRef.current.delete(targetKey);
    }
  }, [api, hasCachedRange, referenceKey, storeCachedDashboard]);

  useEffect(() => {
    refresh();
    return () => {
      requestIdRef.current += 1;
    };
  }, [refresh]);

  const dashboard = Object.prototype.hasOwnProperty.call(cachedDashboards, rangeKey)
    ? cachedDashboards[rangeKey]
    : null;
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

  const getPeriodSnapshot = useCallback((targetPeriod) => {
    if (targetPeriod === period) {
      return {
        period,
        range,
        view,
        trendDays,
        selectedCategory,
        selectedCategoryId: activeCategoryId,
        canFilterByCategory: Array.isArray(dashboard?.categoryDays),
        loading,
        feedback,
        canShowPreviousPeriod: period !== ANALYTICS_PERIOD.ALL,
        canShowNextPeriod: period !== ANALYTICS_PERIOD.ALL && periodOffset < 0
      };
    }
    const targetRange = buildAnalyticsRange(targetPeriod, referenceDateRef.current, 0);
    const targetKey = `${targetPeriod}:${targetRange.startDate}:${targetRange.endDate}`;
    const hasCached = Object.prototype.hasOwnProperty.call(cachedDashboards, targetKey);
    const cached = hasCached ? cachedDashboards[targetKey] : null;
    const targetView = buildAnalyticsView(cached, targetPeriod);
    const targetSelectedCategory = resolveSelectedAnalyticsCategory(
      cached,
      targetView,
      selectedCategoryId
    );
    const targetTrendDays = buildCategoryTrendDays(
      cached,
      targetView,
      targetSelectedCategory?.categoryId ?? null
    );
    return {
      period: targetPeriod,
      range: targetRange,
      view: targetView,
      trendDays: targetTrendDays,
      selectedCategory: targetSelectedCategory,
      selectedCategoryId: targetSelectedCategory?.categoryId ?? null,
      canFilterByCategory: Array.isArray(cached?.categoryDays),
      loading: !hasCached,
      feedback: null,
      canShowPreviousPeriod: targetPeriod !== ANALYTICS_PERIOD.ALL,
      canShowNextPeriod: false
    };
  }, [
    activeCategoryId,
    cachedDashboards,
    dashboard,
    feedback,
    loading,
    period,
    periodOffset,
    range,
    referenceKey,
    selectedCategory,
    selectedCategoryId,
    trendDays,
    view
  ]);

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
    prefetchPeriod,
    getPeriodSnapshot,
    loading,
    feedback,
    refresh
  };
};
