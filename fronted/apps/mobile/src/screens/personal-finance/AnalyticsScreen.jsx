import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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
  Page,
  Section,
} from '../../components/Primitives';
import { usePreferences } from '../../platform/PreferencesProvider';
import { categoryLabel } from './categoryLabel';
import CategoryTotals from './CategoryTotals';
import TrendChart from './TrendChart';

export default function AnalyticsScreen({ api }) {
  const model = useFinanceAnalytics({ api });
  const { t, i18n } = useTranslation();
  const { colors } = usePreferences();
  const number = useMemo(
    () => new Intl.NumberFormat(getLocale(i18n.language)),
    [i18n.language],
  );
  const selectedCategoryName = model.selectedCategory
    ? categoryLabel(model.selectedCategory, t)
    : '';
  const trendTitle = model.selectedCategory
    ? t('spendingTrendByCategory', { category: selectedCategoryName })
    : t('spendingTrend');
  const metrics = [
    ['totalSpent', formatMoney(model.view.totalAmountCents, i18n.language)],
    ['dailyAverage', formatMoney(model.view.averageAmountCents, i18n.language)],
    ['activeDays', number.format(model.view.activeDayCount)],
    ['expenseEntries', number.format(model.view.expenseCount)],
  ];
  return (
    <Page plain>
      <View
        accessibilityRole="tablist"
        accessibilityLabel={t('expenseAnalysis')}
        style={[styles.tabs, { borderColor: colors.line }]}
      >
        {[
          [ANALYTICS_PERIOD.WEEK, 'weeklyAnalysis'],
          [ANALYTICS_PERIOD.MONTH, 'monthlyAnalysis'],
          [ANALYTICS_PERIOD.ALL, 'allTimeAnalysis'],
        ].map(([value, key]) => (
          <Pressable
            key={value}
            accessibilityRole="tab"
            accessibilityLabel={t(key)}
            accessibilityState={{ selected: model.period === value }}
            onPress={() => model.setPeriod(value)}
            style={[
              styles.tab,
              model.period === value && { borderBottomColor: colors.text },
            ]}
          >
            <Label muted={model.period !== value}>{t(key)}</Label>
          </Pressable>
        ))}
      </View>
      <View style={styles.periodNavigation}>
        {model.period !== ANALYTICS_PERIOD.ALL && (
          <PeriodButton
            label={t(
              model.period === ANALYTICS_PERIOD.MONTH
                ? 'previousMonth'
                : 'previousWeek',
            )}
            symbol="‹"
            onPress={model.showPreviousPeriod}
          />
        )}
        <Label muted style={styles.range}>
          {t('analysisRange', {
            start: formatDisplayDate(
              (!model.loading &&
                model.view.expenseCount > 0 &&
                model.view.startDate) ||
                model.range.startDate,
              i18n.language,
            ),
            end: formatDisplayDate(
              (!model.loading &&
                model.view.expenseCount > 0 &&
                model.view.endDate) ||
                model.range.endDate,
              i18n.language,
            ),
          })}
        </Label>
        {model.period !== ANALYTICS_PERIOD.ALL && (
          <PeriodButton
            label={t(
              model.period === ANALYTICS_PERIOD.MONTH
                ? 'nextMonth'
                : 'nextWeek',
            )}
            symbol="›"
            onPress={model.showNextPeriod}
            disabled={!model.canShowNextPeriod}
          />
        )}
      </View>
      {model.loading ? (
        <Loading />
      ) : model.feedback ? (
        <>
          <Label>{t(model.feedback.key)}</Label>
          <Action title={t('retry')} onPress={model.refresh} />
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
          {model.view.expenseCount === 0 ? (
            <Label muted style={styles.empty}>
              {t('noAnalysisData')}
            </Label>
          ) : (
            <>
              <Section
                plain
                title={trendTitle}
                action={
                  model.selectedCategory ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('showAllCategories')}
                      onPress={model.clearSelectedCategory}
                      style={({ pressed }) => [
                        styles.clearCategory,
                        pressed && { opacity: 0.65 },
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
                  key={model.period}
                  days={model.trendDays}
                  label={trendTitle}
                />
              </Section>
              <CategoryTotals
                items={model.view.categoryTotals}
                breakdown
                selectedCategoryId={model.selectedCategoryId}
                onSelectCategory={
                  model.canFilterByCategory ? model.toggleCategory : null
                }
              />
            </>
          )}
        </>
      )}
    </Page>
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
  tabs: { flexDirection: 'row', borderBottomWidth: 1 },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
    minHeight: 44,
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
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
  clearCategoryLabel: { fontSize: 13, fontWeight: '500' },
});
