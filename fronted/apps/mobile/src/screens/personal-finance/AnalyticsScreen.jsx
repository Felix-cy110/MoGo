import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFinanceAnalytics } from '@mogo/personal-finance-react';
import {
  ANALYTICS_PERIOD,
  formatDisplayDate,
  formatMoney,
  getLocale,
} from '@mogo/personal-finance-core';
import {
  Action,
  Label,
  Loading,
  Section,
} from '../../components/Primitives';
import { usePreferences } from '../../platform/PreferencesProvider';
import { categoryLabel } from './categoryLabel';
import CategoryTotals from './CategoryTotals';
import TrendChart from './TrendChart';

const PERIOD_TABS = [
  [ANALYTICS_PERIOD.WEEK, 'weeklyAnalysis'],
  [ANALYTICS_PERIOD.MONTH, 'monthlyAnalysis'],
  [ANALYTICS_PERIOD.ALL, 'allTimeAnalysis'],
];
const PERIODS = PERIOD_TABS.map(([value]) => value);
const PROGRAMMATIC_SETTLE_MS = 400;

export default function AnalyticsScreen({ api }) {
  const model = useFinanceAnalytics({ api });
  const { t, i18n } = useTranslation();
  const { colors } = usePreferences();
  const number = useMemo(
    () => new Intl.NumberFormat(getLocale(i18n.language)),
    [i18n.language],
  );
  const activeIndex = Math.max(0, PERIODS.indexOf(model.period));

  const [pagerWidth, setPagerWidth] = useState(0);
  const [tabsWidth, setTabsWidth] = useState(0);
  const [highlightedIndex, setHighlightedIndex] = useState(activeIndex);
  const [previewIndices, setPreviewIndices] = useState([]);
  const [chartScrubbing, setChartScrubbing] = useState(false);

  const pagerRef = useRef(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const prevPagerWidthRef = useRef(0);
  const highlightedIndexRef = useRef(activeIndex);
  const previewKeyRef = useRef('');
  const programmaticTargetRef = useRef(null);
  const settleTimerRef = useRef(null);

  const clearSettleTimer = useCallback(() => {
    if (settleTimerRef.current != null) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearSettleTimer(), [clearSettleTimer]);

  const updateHighlightedIndex = useCallback(nextIndex => {
    if (highlightedIndexRef.current !== nextIndex) {
      highlightedIndexRef.current = nextIndex;
      setHighlightedIndex(nextIndex);
    }
  }, []);

  const updatePreviewIndices = useCallback(indices => {
    const unique = [];
    for (const index of indices) {
      if (!unique.includes(index)) unique.push(index);
    }
    const key = unique.join(',');
    if (previewKeyRef.current !== key) {
      previewKeyRef.current = key;
      setPreviewIndices(unique);
    }
  }, []);

  const scrollPagerTo = useCallback((x, animated) => {
    const node = pagerRef.current?.getNode
      ? pagerRef.current.getNode()
      : pagerRef.current;
    node?.scrollTo?.({ x, animated });
  }, []);

  useEffect(() => {
    if (programmaticTargetRef.current === null && previewKeyRef.current === '') {
      updateHighlightedIndex(activeIndex);
    }
  }, [activeIndex, updateHighlightedIndex]);

  useEffect(() => {
    if (pagerWidth <= 0) return;
    if (prevPagerWidthRef.current !== pagerWidth) {
      prevPagerWidthRef.current = pagerWidth;
      const targetX = activeIndex * pagerWidth;
      scrollX.setValue(targetX);
      scrollPagerTo(targetX, false);
    }
  }, [activeIndex, pagerWidth, scrollPagerTo, scrollX]);

  const commitSettledIndex = useCallback(
    settledIndex => {
      clearSettleTimer();
      programmaticTargetRef.current = null;
      updatePreviewIndices([]);
      updateHighlightedIndex(settledIndex);
      const nextPeriod = PERIODS[settledIndex];
      if (nextPeriod && nextPeriod !== model.period) {
        model.setPeriod(nextPeriod);
      }
    },
    [clearSettleTimer, model, updateHighlightedIndex, updatePreviewIndices],
  );

  const handleScrollBeginDrag = useCallback(() => {
    clearSettleTimer();
    programmaticTargetRef.current = null;
  }, [clearSettleTimer]);

  const handleScroll = useCallback(
    event => {
      if (pagerWidth <= 0) return;
      const rawX = event?.nativeEvent?.contentOffset?.x ?? 0;
      const maxOffset = pagerWidth * (PERIODS.length - 1);
      const clamped = Math.max(0, Math.min(maxOffset, rawX));
      const nearest = Math.round(clamped / pagerWidth);
      updateHighlightedIndex(nearest);

      const left = Math.floor(clamped / pagerWidth);
      const right = Math.ceil(clamped / pagerWidth);
      const visibleNeighbors = [];
      for (const candidate of [left, right]) {
        if (candidate !== activeIndex) {
          visibleNeighbors.push(candidate);
          model.prefetchPeriod(PERIODS[candidate]);
        }
      }

      if (programmaticTargetRef.current !== null) {
        const target = programmaticTargetRef.current;
        if (Math.abs(clamped - target * pagerWidth) <= 2) {
          programmaticTargetRef.current = null;
          clearSettleTimer();
          updatePreviewIndices([]);
        }
        return;
      }

      updatePreviewIndices(visibleNeighbors);
    },
    [
      activeIndex,
      clearSettleTimer,
      model,
      pagerWidth,
      updateHighlightedIndex,
      updatePreviewIndices,
    ],
  );

  const handleAnimatedScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: true,
        listener: handleScroll,
      }),
    [handleScroll, scrollX],
  );

  const handleMomentumScrollEnd = useCallback(
    event => {
      if (pagerWidth <= 0) return;
      const rawX = event?.nativeEvent?.contentOffset?.x ?? 0;
      const settledIndex = Math.max(
        0,
        Math.min(PERIODS.length - 1, Math.round(rawX / pagerWidth)),
      );
      commitSettledIndex(settledIndex);
    },
    [commitSettledIndex, pagerWidth],
  );

  const handleScrollEndDrag = useCallback(
    event => {
      if (pagerWidth <= 0) return;
      const rawX = event?.nativeEvent?.contentOffset?.x ?? 0;
      const nearest = Math.max(
        0,
        Math.min(PERIODS.length - 1, Math.round(rawX / pagerWidth)),
      );
      const velocityX = Math.abs(event?.nativeEvent?.velocity?.x ?? 0);
      if (
        Math.abs(rawX - nearest * pagerWidth) <= 1 &&
        velocityX < 0.05
      ) {
        commitSettledIndex(nearest);
      }
    },
    [commitSettledIndex, pagerWidth],
  );

  const handleSelectTab = useCallback(
    targetIndex => {
      const targetPeriod = PERIODS[targetIndex];
      if (!targetPeriod) return;
      if (pagerWidth <= 0) {
        model.setPeriod(targetPeriod);
        return;
      }
      if (targetIndex === activeIndex && model.periodOffset === 0) {
        scrollPagerTo(targetIndex * pagerWidth, true);
        return;
      }
      clearSettleTimer();
      const traversed = [];
      const low = Math.min(activeIndex, targetIndex);
      const high = Math.max(activeIndex, targetIndex);
      for (let index = low; index <= high; index += 1) {
        traversed.push(index);
        if (index !== activeIndex) model.prefetchPeriod(PERIODS[index]);
      }
      updatePreviewIndices(traversed);
      programmaticTargetRef.current = targetIndex;
      updateHighlightedIndex(targetIndex);
      model.setPeriod(targetPeriod);
      scrollPagerTo(targetIndex * pagerWidth, true);
      settleTimerRef.current = setTimeout(() => {
        settleTimerRef.current = null;
        programmaticTargetRef.current = null;
        updatePreviewIndices([]);
      }, PROGRAMMATIC_SETTLE_MS);
    },
    [
      activeIndex,
      clearSettleTimer,
      model,
      pagerWidth,
      scrollPagerTo,
      updateHighlightedIndex,
      updatePreviewIndices,
    ],
  );

  const handleScrubStart = useCallback(() => setChartScrubbing(true), []);
  const handleScrubEnd = useCallback(() => setChartScrubbing(false), []);

  const hasIndicator = pagerWidth > 0 && tabsWidth > 0;
  const indicatorWidth = hasIndicator ? tabsWidth / PERIODS.length : 0;
  const indicatorTranslateX = useMemo(() => {
    if (!hasIndicator) return 0;
    return scrollX.interpolate({
      inputRange: [0, pagerWidth, pagerWidth * 2],
      outputRange: [0, indicatorWidth, indicatorWidth * 2],
      extrapolate: 'clamp',
    });
  }, [hasIndicator, indicatorWidth, pagerWidth, scrollX]);

  const renderPane = panePeriod => {
    const isActive = panePeriod === model.period;
    const snapshot = model.getPeriodSnapshot(panePeriod);
    return (
      <AnalyticsPeriodPane
        colors={colors}
        i18n={i18n}
        isActive={isActive}
        number={number}
        onClearCategory={model.clearSelectedCategory}
        onNextPeriod={model.showNextPeriod}
        onPreviousPeriod={model.showPreviousPeriod}
        onRetry={model.refresh}
        onScrubEnd={handleScrubEnd}
        onScrubStart={handleScrubStart}
        onSelectCategory={model.toggleCategory}
        snapshot={snapshot}
        t={t}
      />
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.surface }]}>
      <View style={styles.tabsContainer}>
        <View
          accessibilityRole="tablist"
          accessibilityLabel={t('expenseAnalysis')}
          onLayout={event => {
            const nextWidth = Math.round(event.nativeEvent.layout.width);
            if (nextWidth > 0 && nextWidth !== tabsWidth) {
              setTabsWidth(nextWidth);
            }
          }}
          style={[styles.tabs, { borderColor: colors.line }]}
        >
          {PERIOD_TABS.map(([value, key], index) => {
            const selected = highlightedIndex === index;
            return (
              <Pressable
                key={value}
                accessibilityRole="tab"
                accessibilityLabel={t(key)}
                accessibilityState={{ selected }}
                onPress={() => handleSelectTab(index)}
                style={[
                  styles.tab,
                  !hasIndicator &&
                    selected && { borderBottomColor: colors.text },
                ]}
              >
                <Label muted={!selected}>{t(key)}</Label>
              </Pressable>
            );
          })}
          {hasIndicator && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.tabIndicator,
                {
                  width: indicatorWidth,
                  backgroundColor: colors.text,
                  transform: [{ translateX: indicatorTranslateX }],
                },
              ]}
            />
          )}
        </View>
      </View>
      <View
        onLayout={event => {
          const nextWidth = Math.round(event.nativeEvent.layout.width);
          if (nextWidth > 0 && nextWidth !== pagerWidth) {
            setPagerWidth(nextWidth);
          }
        }}
        style={styles.pagerWrapper}
      >
        <Animated.ScrollView
          ref={pagerRef}
          testID="analyticsPager"
          horizontal
          pagingEnabled
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          bounces={false}
          overScrollMode="never"
          scrollEventThrottle={16}
          scrollEnabled={!chartScrubbing && pagerWidth > 0}
          onScroll={handleAnimatedScroll}
          onScrollBeginDrag={handleScrollBeginDrag}
          onScrollEndDrag={handleScrollEndDrag}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          contentContainerStyle={
            pagerWidth === 0 ? styles.fallbackContent : undefined
          }
          style={styles.pager}
        >
          {pagerWidth === 0 ? (
            <View style={styles.fallbackPage}>{renderPane(model.period)}</View>
          ) : (
            PERIODS.map((panePeriod, index) => {
              const shouldMount =
                index === activeIndex || previewIndices.includes(index);
              return (
                <View
                  key={panePeriod}
                  style={[styles.pageSlot, { width: pagerWidth }]}
                >
                  {shouldMount ? renderPane(panePeriod) : null}
                </View>
              );
            })
          )}
        </Animated.ScrollView>
      </View>
    </View>
  );
}

function AnalyticsPeriodPane({
  snapshot,
  isActive,
  colors,
  t,
  i18n,
  number,
  onPreviousPeriod,
  onNextPeriod,
  onRetry,
  onClearCategory,
  onSelectCategory,
  onScrubStart,
  onScrubEnd,
}) {
  const selectedCategoryName = snapshot.selectedCategory
    ? categoryLabel(snapshot.selectedCategory, t)
    : '';
  const trendTitle = snapshot.selectedCategory
    ? t('spendingTrendByCategory', { category: selectedCategoryName })
    : t('spendingTrend');
  const metrics = [
    ['totalSpent', formatMoney(snapshot.view.totalAmountCents, i18n.language)],
    [
      'dailyAverage',
      formatMoney(snapshot.view.averageAmountCents, i18n.language),
    ],
    ['activeDays', number.format(snapshot.view.activeDayCount)],
    ['expenseEntries', number.format(snapshot.view.expenseCount)],
  ];

  return (
    <ScrollView
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.pageContent}
    >
      <View style={styles.periodNavigation}>
        {snapshot.period !== ANALYTICS_PERIOD.ALL && (
          <PeriodButton
            label={t(
              snapshot.period === ANALYTICS_PERIOD.MONTH
                ? 'previousMonth'
                : 'previousWeek',
            )}
            symbol="‹"
            onPress={onPreviousPeriod}
          />
        )}
        <Label muted style={styles.range}>
          {t('analysisRange', {
            start: formatDisplayDate(
              (!snapshot.loading &&
                snapshot.view.expenseCount > 0 &&
                snapshot.view.startDate) ||
                snapshot.range.startDate,
              i18n.language,
            ),
            end: formatDisplayDate(
              (!snapshot.loading &&
                snapshot.view.expenseCount > 0 &&
                snapshot.view.endDate) ||
                snapshot.range.endDate,
              i18n.language,
            ),
          })}
        </Label>
        {snapshot.period !== ANALYTICS_PERIOD.ALL && (
          <PeriodButton
            label={t(
              snapshot.period === ANALYTICS_PERIOD.MONTH
                ? 'nextMonth'
                : 'nextWeek',
            )}
            symbol="›"
            onPress={onNextPeriod}
            disabled={!snapshot.canShowNextPeriod}
          />
        )}
      </View>
      {snapshot.loading ? (
        <Loading />
      ) : snapshot.feedback ? (
        <>
          <Label>{t(snapshot.feedback.key)}</Label>
          <Action title={t('retry')} onPress={onRetry} />
        </>
      ) : (
        <>
          <View style={[styles.metrics, { borderColor: colors.line }]}>
            {metrics.map(([key, value], index) => (
              <View
                key={key}
                style={[
                  styles.metric,
                  index % 2 === 0 && styles.leftMetric,
                  index > 1 && styles.bottomMetric,
                  { borderColor: colors.line },
                ]}
              >
                <Label muted style={styles.metricLabel}>
                  {t(key)}
                </Label>
                <Label style={styles.metricValue}>{value}</Label>
              </View>
            ))}
          </View>
          {snapshot.view.expenseCount === 0 ? (
            <Label muted style={styles.empty}>
              {t('noAnalysisData')}
            </Label>
          ) : (
            <>
              <Section
                plain
                title={trendTitle}
                action={
                  snapshot.selectedCategory ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('showAllCategories')}
                      onPress={onClearCategory}
                      style={({ pressed }) => [
                        styles.clearCategory,
                        pressed && styles.clearCategoryPressed,
                      ]}
                    >
                      <Label
                        style={[
                          styles.clearCategoryLabel,
                          { color: colors.accent },
                        ]}
                      >
                        {t('showAllCategories')}
                      </Label>
                    </Pressable>
                  ) : null
                }
              >
                <TrendChart
                  key={snapshot.period}
                  days={snapshot.trendDays}
                  label={trendTitle}
                  onScrubStart={isActive ? onScrubStart : undefined}
                  onScrubEnd={isActive ? onScrubEnd : undefined}
                />
              </Section>
              <CategoryTotals
                items={snapshot.view.categoryTotals}
                breakdown
                selectedCategoryId={snapshot.selectedCategoryId}
                onSelectCategory={
                  snapshot.canFilterByCategory ? onSelectCategory : null
                }
              />
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

function PeriodButton({ label, symbol, onPress, disabled = false }) {
  const { colors } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.periodButton,
        { opacity: disabled ? 0.3 : pressed ? 0.55 : 1 },
      ]}
    >
      <Label style={[styles.periodButtonLabel, { color: colors.text }]}>
        {symbol}
      </Label>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  tabsContainer: { paddingHorizontal: 16, paddingTop: 16 },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    position: 'relative',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
    minHeight: 44,
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabIndicator: {
    position: 'absolute',
    left: 0,
    bottom: -1,
    height: 2,
  },
  pagerWrapper: { flex: 1 },
  pager: { flex: 1 },
  fallbackContent: { flexGrow: 1 },
  fallbackPage: { flex: 1 },
  pageSlot: { flex: 1 },
  pageContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    flexGrow: 1,
  },
  periodNavigation: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  periodButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodButtonLabel: { fontSize: 28, lineHeight: 32 },
  range: { minWidth: 180, textAlign: 'center', fontSize: 13 },
  metrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 24,
  },
  metric: { width: '50%', padding: 16 },
  leftMetric: { borderRightWidth: StyleSheet.hairlineWidth },
  bottomMetric: { borderTopWidth: StyleSheet.hairlineWidth },
  metricLabel: { fontSize: 12 },
  metricValue: {
    fontSize: 18,
    fontWeight: '600',
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  empty: { paddingVertical: 24 },
  clearCategory: { minHeight: 28, justifyContent: 'center', paddingLeft: 8 },
  clearCategoryPressed: { opacity: 0.65 },
  clearCategoryLabel: { fontSize: 13, fontWeight: '500' },
});
