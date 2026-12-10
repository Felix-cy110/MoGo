import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAnalyticsView, buildTrendChart, findNearestTrendPoint, resolveAlertMessageKey } from '../src/index.js';

test('chart handles empty, single and zero-spending series without invalid coordinates', () => {
  assert.equal(findNearestTrendPoint([], 20), null);
  assert.equal(buildTrendChart([]).areaPoints, '');
  const single = buildTrendChart([{ date: '2026-11-23', amountCents: 0 }]);
  assert.equal(single.points[0].x, single.padding.left + single.chartWidth / 2);
  assert.equal(single.points[0].y, single.padding.top + single.chartHeight);
  assert.equal(findNearestTrendPoint(single.points, -100), 0);
});

test('both chart sizes select the same day at corresponding positions and clamp outside touches', () => {
  const days = Array.from({ length: 30 }, (_, index) => ({ date: `2026-11-${String(index + 1).padStart(2, '0')}`, amountCents: index * 100 }));
  for (const width of [280, 760]) {
    const chart = buildTrendChart(days, { width });
    assert.equal(findNearestTrendPoint(chart.points, -10), 0);
    assert.equal(findNearestTrendPoint(chart.points, width + 50), 29);
    assert.equal(findNearestTrendPoint(chart.points, chart.points[13].x + 0.1), 13);
    assert.ok(chart.points.every(point => Number.isFinite(point.y) && point.y >= chart.padding.top));
    assert.ok(chart.labelStep > 1);
    assert.equal(chart.labelPoints[0].date, days[0].date);
    assert.equal(chart.labelPoints.at(-1).date, days.at(-1).date);
  }
});

test('chart bounds SVG polyline vertices on multi-year series while preserving peaks and exact lookup', () => {
  const days = Array.from({ length: 1200 }, (_, index) => {
    const date = new Date(2023, 0, 1 + index);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return { date: iso, amountCents: index === 600 ? 999900 : (index % 17) * 100 };
  });
  const chart = buildTrendChart(days, { width: 320, maxLabels: 5 });
  assert.equal(chart.points.length, 1200);
  const vertices = chart.linePoints.split(' ');
  assert.ok(vertices.length <= 240);
  assert.ok(vertices.some(vertex => vertex.endsWith(`,${chart.padding.top}`)));
  assert.ok(chart.labelPoints.length <= 6);
  assert.equal(findNearestTrendPoint(chart.points, chart.points[600].x), 600);
});

test('chart prevents X-axis label overlap across series lengths and widths including 17-day series', () => {
  const makeDays = (length) => Array.from({ length }, (_, index) => {
    const date = new Date(2026, 10, 24 + index);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return { date: iso, amountCents: (index + 1) * 100 };
  });
  const padding = { top: 36, right: 24, bottom: 36, left: 24 };
  for (const length of [2, 3, 7, 10, 11, 14, 17, 20, 27, 30, 60, 180, 365]) {
    const days = makeDays(length);
    for (const width of [280, 320, 360, 390, 760]) {
      const maxLabels = width < 360 ? 5 : 7;
      const chart = buildTrendChart(days, { width, padding, maxLabels });
      assert.equal(chart.labelPoints[0].date, days[0].date);
      assert.equal(chart.labelPoints.at(-1).date, days.at(-1).date);
      assert.ok(chart.labelPoints.length <= maxLabels);
      for (let i = 1; i < chart.labelPoints.length; i += 1) {
        assert.ok(chart.labelPoints[i].x - chart.labelPoints[i - 1].x >= 48);
      }
    }
  }
  const seventeenDayChart = buildTrendChart(makeDays(17), { width: 360, padding, maxLabels: 7 });
  const dates = seventeenDayChart.labelPoints.map((point) => point.date);
  assert.ok(!(dates.includes('2026-12-09') && dates.includes('2026-12-10')));
});

test('analytics shares rounded category percentages while keeping Other last', () => {
  const view = buildAnalyticsView({ totalAmountCents: 300, categoryTotals: [
    { categoryCode: 'OTHER', amountCents: 100 }, { categoryCode: 'MEAL', amountCents: 200 }
  ] }, 'week');
  assert.deepEqual(view.categoryTotals.map(item => [item.categoryCode, item.sharePercent]), [['MEAL', 67], ['OTHER', 33]]);
  assert.equal(buildAnalyticsView({ totalAmountCents: 0, categoryTotals: [{ amountCents: 0 }] }).categoryTotals[0].sharePercent, 0);
});

test('budget warning language describes the selected day in both clients', () => {
  assert.equal(resolveAlertMessageKey({ thresholdPercent: 80 }), 'alertWarning');
  assert.equal(resolveAlertMessageKey({ thresholdPercent: 100 }), 'alertExceeded');
  assert.equal(resolveAlertMessageKey({ messageKey: 'alert.budget.warning' }, { isToday: false }), 'alertWarningYesterday');
  assert.equal(resolveAlertMessageKey({ thresholdPercent: 100 }, { isToday: false }), 'alertExceededYesterday');
});
