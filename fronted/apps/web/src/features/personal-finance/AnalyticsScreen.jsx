import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  ANALYTICS_PERIOD,
  buildTrendChart,
  findNearestTrendPoint,
  formatDisplayDate,
  formatMoney,
  getLocale,
  resolveCategoryMessageKey
} from '@mogo/personal-finance-core';
import { useFinanceAnalytics } from '@mogo/personal-finance-react';
import { AppControls } from '../../components/AppControls';
import { api } from '../../services/api';

function BackButton({ label, onClick }) {
  return (
    <button className="back-button" type="button" onClick={onClick} aria-label={label}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none">
        <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

function Metric({ label, value }) {
  return (
    <div className="analytics-metric">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
    </div>
  );
}

const MAX_POINT_MARKERS = 45;

function LineChart({ days, language, label }) {
  const [selectedIndex, setSelectedIndex] = useState(null);
  useEffect(() => {
    setSelectedIndex(null);
  }, [days]);
  const { width, height, padding, chartWidth, chartHeight, points, linePoints, areaPoints, labelPoints } = useMemo(
    () => buildTrendChart(days),
    [days]
  );
  const dateFormatter = useMemo(
    () => new Intl.DateTimeFormat(getLocale(language), { month: 'numeric', day: 'numeric' }),
    [language]
  );
  const showPointMarkers = points.length <= MAX_POINT_MARKERS;
  const activeIndex = selectedIndex === null || !points.length ? null : Math.min(selectedIndex, points.length - 1);
  const selectedPoint = activeIndex === null ? null : points[activeIndex];
  const tooltipWidth = 96;
  const tooltipHeight = 30;
  const tooltipX = selectedPoint
    ? Math.min(Math.max(selectedPoint.x - tooltipWidth / 2, padding.left), width - padding.right - tooltipWidth)
    : 0;
  const tooltipY = selectedPoint
    ? Math.max(padding.top, selectedPoint.y - tooltipHeight - 12)
    : 0;

  const getNearestPointIndex = (clientX, element) => {
    const bounds = element.getBoundingClientRect();
    const viewBoxX = ((clientX - bounds.left) / bounds.width) * width;
    return findNearestTrendPoint(points, viewBoxX);
  };

  // Web 端用鼠标/指针移动模拟手机端手指滑动，RN 端复用同一交互意图。
  const handlePointerMove = (event) => {
    const next = getNearestPointIndex(event.clientX, event.currentTarget);
    setSelectedIndex((current) => (current === next ? current : next));
  };

  const handlePointerDown = (event) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const next = getNearestPointIndex(event.clientX, event.currentTarget);
    setSelectedIndex((current) => (current === next ? current : next));
  };

  const handlePointerLeave = (event) => {
    if (event.pointerType === 'mouse') {
      setSelectedIndex(null);
    }
  };

  return (
    <svg
      className="analytics-line-svg"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerLeave={handlePointerLeave}
    >
      {[0, 0.5, 1].map((ratio) => {
        const y = padding.top + chartHeight * ratio;
        return <line className="analytics-grid-line" key={ratio} x1={padding.left} x2={padding.left + chartWidth} y1={y} y2={y} />;
      })}
      <polygon className="analytics-area" points={areaPoints} />
      {selectedPoint && (
        <line
          className="analytics-focus-line"
          x1={selectedPoint.x}
          x2={selectedPoint.x}
          y1={padding.top}
          y2={padding.top + chartHeight}
        />
      )}
      <polyline className="analytics-line" points={linePoints} />
      {showPointMarkers && points.map((point) => (
        <circle
          key={point.date}
          className="analytics-point"
          cx={point.x}
          cy={point.y}
          r="4"
        >
          <title>{formatMoney(point.amountCents, language)}</title>
        </circle>
      ))}
      {labelPoints.map((point) => (
        <text key={point.date} className="analytics-axis-label" x={point.x} y={height - 16} textAnchor="middle">
          {dateFormatter.format(new Date(`${point.date}T00:00:00`))}
        </text>
      ))}
      {selectedPoint && (
        <circle
          className="analytics-point analytics-point-selected"
          cx={selectedPoint.x}
          cy={selectedPoint.y}
          r="6"
        />
      )}
      {selectedPoint && (
        <g className="analytics-tooltip" pointerEvents="none">
          <rect x={tooltipX} y={tooltipY} width={tooltipWidth} height={tooltipHeight} rx="4" />
          <text className="analytics-tooltip-amount" x={tooltipX + tooltipWidth / 2} y={tooltipY + 20} textAnchor="middle">
            {formatMoney(selectedPoint.amountCents, language)}
          </text>
        </g>
      )}
      <rect
        className="analytics-interaction-layer"
        x={padding.left}
        y={padding.top}
        width={chartWidth}
        height={chartHeight}
        aria-hidden="true"
      />
    </svg>
  );
}

export function AnalyticsScreen({ onBack, onOpenProfile, onOpenSettings }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage || i18n.language;
  const analytics = useFinanceAnalytics({ api });
  const feedbackText = analytics.feedback ? t(analytics.feedback.key) : '';

  useEffect(() => {
    document.title = `${t('expenseAnalysis')} · ${t('appName')}`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('expenseAnalysisDescription'));
  }, [language, t]);

  const displayStartDate = (!analytics.loading && analytics.view.expenseCount > 0 && analytics.view.startDate)
    || analytics.range.startDate;
  const displayEndDate = (!analytics.loading && analytics.view.expenseCount > 0 && analytics.view.endDate)
    || analytics.range.endDate;
  const rangeText = t('analysisRange', {
    start: formatDisplayDate(displayStartDate, language),
    end: formatDisplayDate(displayEndDate, language)
  });
  const previousPeriodLabel = t(
    analytics.period === ANALYTICS_PERIOD.MONTH ? 'previousMonth' : 'previousWeek'
  );
  const nextPeriodLabel = t(
    analytics.period === ANALYTICS_PERIOD.MONTH ? 'nextMonth' : 'nextWeek'
  );
  const selectedCategoryMessageKey = analytics.selectedCategory
    ? resolveCategoryMessageKey(analytics.selectedCategory)
    : null;
  const selectedCategoryName = analytics.selectedCategory
    ? (selectedCategoryMessageKey ? t(selectedCategoryMessageKey) : analytics.selectedCategory.categoryName)
    : '';
  const trendTitle = analytics.selectedCategory
    ? t('spendingTrendByCategory', { category: selectedCategoryName })
    : t('spendingTrend');

  return (
    <main className="min-h-screen bg-white text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-5 px-5 py-2 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <BackButton label={t('backToFinance')} onClick={onBack} />
            <h1 className="truncate text-xl font-semibold">{t('expenseAnalysis')}</h1>
          </div>
          <AppControls onOpenProfile={onOpenProfile} onOpenSettings={onOpenSettings} />
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-5 py-7 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="analytics-tabs" role="tablist" aria-label={t('expenseAnalysis')}>
            <button
              className={analytics.period === ANALYTICS_PERIOD.WEEK ? 'analytics-tab analytics-tab-active' : 'analytics-tab'}
              type="button"
              role="tab"
              aria-selected={analytics.period === ANALYTICS_PERIOD.WEEK}
              onClick={() => analytics.setPeriod(ANALYTICS_PERIOD.WEEK)}
            >
              {t('weeklyAnalysis')}
            </button>
            <button
              className={analytics.period === ANALYTICS_PERIOD.MONTH ? 'analytics-tab analytics-tab-active' : 'analytics-tab'}
              type="button"
              role="tab"
              aria-selected={analytics.period === ANALYTICS_PERIOD.MONTH}
              onClick={() => analytics.setPeriod(ANALYTICS_PERIOD.MONTH)}
            >
              {t('monthlyAnalysis')}
            </button>
            <button
              className={analytics.period === ANALYTICS_PERIOD.ALL
                ? 'analytics-tab analytics-tab-active'
                : 'analytics-tab'}
              type="button"
              role="tab"
              aria-selected={analytics.period === ANALYTICS_PERIOD.ALL}
              onClick={() => analytics.setPeriod(ANALYTICS_PERIOD.ALL)}
            >
              {t('allTimeAnalysis')}
            </button>
          </div>
          <div className="analytics-period-navigation">
            {analytics.period !== ANALYTICS_PERIOD.ALL && (
              <button
                className="analytics-period-button"
                type="button"
                onClick={analytics.showPreviousPeriod}
                aria-label={previousPeriodLabel}
                title={previousPeriodLabel}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
            )}
            <p className="analytics-range">{rangeText}</p>
            {analytics.period !== ANALYTICS_PERIOD.ALL && (
              <button
                className="analytics-period-button"
                type="button"
                onClick={analytics.showNextPeriod}
                disabled={!analytics.canShowNextPeriod}
                aria-label={nextPeriodLabel}
                title={nextPeriodLabel}
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {analytics.feedback?.type === 'error' && <div className="notice notice-error mt-5">{feedbackText}</div>}
        {analytics.loading && <p className="py-10 text-sm text-slate-500 dark:text-slate-400">{t('loadingAnalysis')}</p>}

        {!analytics.loading && (
          <>
            <section className="analytics-metrics mt-6">
              <Metric label={t('totalSpent')} value={formatMoney(analytics.view.totalAmountCents, language)} />
              <Metric label={t('dailyAverage')} value={formatMoney(analytics.view.averageAmountCents, language)} />
              <Metric label={t('activeDays')} value={analytics.view.activeDayCount} />
              <Metric label={t('expenseEntries')} value={analytics.view.expenseCount} />
            </section>

            {analytics.view.expenseCount === 0 ? (
              <p className="mt-8 border-y border-slate-200 py-8 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
                {t('noAnalysisData')}
              </p>
            ) : (
              <div className="mt-8 grid gap-8 lg:grid-cols-[1.35fr_1fr]">
                <section>
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="section-title">{trendTitle}</h2>
                    {analytics.selectedCategory && (
                      <button
                        className="analytics-clear-category"
                        type="button"
                        onClick={analytics.clearSelectedCategory}
                      >
                        {t('showAllCategories')}
                      </button>
                    )}
                  </div>
                  <div className="analytics-line-chart mt-4">
                    <LineChart
                      days={analytics.trendDays}
                      language={language}
                      label={trendTitle}
                    />
                  </div>
                </section>

                <section>
                  <h2 className="section-title">{t('categoryBreakdown')}</h2>
                  <div className="mt-4 border-y border-slate-200 dark:border-slate-800">
                    {analytics.view.categoryTotals.map((category) => {
                      const messageKey = resolveCategoryMessageKey(category);
                      const name = messageKey ? t(messageKey) : category.categoryName;
                      const percent = category.sharePercent;
                      const selected = analytics.canFilterByCategory
                        && analytics.selectedCategoryId === category.categoryId;
                      const content = (
                        <>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{name}</p>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                              {category.expenseCount} {t('count')} · {percent}%
                            </p>
                          </div>
                          <p className="text-sm font-medium">{formatMoney(category.amountCents, language)}</p>
                        </>
                      );
                      if (analytics.canFilterByCategory) {
                        return (
                          <button
                            key={category.categoryId}
                            type="button"
                            className={selected
                              ? 'analytics-category-row analytics-category-row-button analytics-category-row-selected'
                              : 'analytics-category-row analytics-category-row-button'}
                            aria-pressed={selected}
                            onClick={() => analytics.toggleCategory(category.categoryId)}
                          >
                            {content}
                          </button>
                        );
                      }
                      return (
                        <div className="analytics-category-row" key={category.categoryId}>
                          {content}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
