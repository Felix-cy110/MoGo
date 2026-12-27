import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert, Modal, TextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from '../src/platform/i18n';
import { PreferencesProvider } from '../src/platform/PreferencesProvider';
import FinanceScreen from '../src/screens/personal-finance/FinanceScreen';
import AnalyticsScreen from '../src/screens/personal-finance/AnalyticsScreen';
import CategoriesScreen from '../src/screens/personal-finance/CategoriesScreen';
import BudgetOverview from '../src/screens/personal-finance/BudgetOverview';
import CategoryTotals from '../src/screens/personal-finance/CategoryTotals';
import TrendChart from '../src/screens/personal-finance/TrendChart';
import { Action, Row } from '../src/components/Primitives';
import { formatMoney } from '@mogo/personal-finance-core';

let tree;
const categories = [
  { id: 1, code: 'MEAL', name: '正餐', active: true, notePolicy: 'OPTIONAL' },
  { id: 4, code: 'OTHER', name: '其他', active: true, notePolicy: 'REQUIRED' },
];
const oldExpense = {
  id: 1,
  categoryId: 1,
  categoryCode: 'MEAL',
  amountCents: 5000,
  occurredAt: '2026-11-22T12:00:00+08:00',
};
const newExpense = {
  ...oldExpense,
  amountCents: 7500,
  id: 2,
  occurredAt: '2026-11-23T12:00:00+08:00',
};
const dashboard = {
  budgetSet: true,
  budgetAmountCents: 10000,
  totalAmountCents: 12500,
  remainingAmountCents: -2500,
  usagePercent: 125,
  expenses: [oldExpense, newExpense],
  categoryTotals: [
    {
      categoryId: 1,
      categoryCode: 'MEAL',
      amountCents: 12500,
      expenseCount: 2,
    },
  ],
};
beforeEach(() => jest.spyOn(Alert, 'alert').mockImplementation(() => {}));
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  tree = null;
  jest.useRealTimers();
  jest.restoreAllMocks();
});
async function render(element, language = 'zh', theme = 'light') {
  await i18n.changeLanguage(language);
  await AsyncStorage.multiSet([
    ['mogo.language', language],
    ['mogo.theme', theme],
  ]);
  await act(async () => {
    tree = renderer.create(
      <PreferencesProvider>{element}</PreferencesProvider>,
    );
  });
}
const action = key =>
  tree.root
    .findAllByType(Action)
    .find(item => item.props.title === i18n.t(key));
const input = key =>
  tree.root
    .findAllByType(TextInput)
    .find(item => item.props.accessibilityLabel === i18n.t(key));
const button = key =>
  tree.root.findAll(
    item =>
      item.props.accessibilityLabel === i18n.t(key) &&
      typeof item.props.onPress === 'function',
  )[0];

test.each([
  ['zh', 'light'],
  ['zh', 'dark'],
  ['en', 'light'],
  ['en', 'dark'],
])(
  'finance exposes Web overview, colocated actions and yesterday permissions in %s/%s',
  async (language, theme) => {
    const api = {
      getCategories: async () => categories,
      getDashboard: jest.fn(async () => dashboard),
      addExpense: jest.fn(async () => ({ alerts: [{ thresholdPercent: 80 }] })),
      updateExpense: jest.fn(),
    };
    const navigate = jest.fn();
    await render(
      <FinanceScreen api={api} navigate={navigate} date="2026-11-23" />,
      language,
      theme,
    );
    expect(
      tree.root
        .findByType(BudgetOverview)
        .findAllByType(Action)
        .map(item => item.props.title),
    ).toContain(i18n.t('saveBudget'));
    const categoryRow = tree.root
      .findAllByType(Row)
      .find(row => row.props.label === i18n.t('category'));
    expect(categoryRow.findByType(Action).props.title).toBe(
      i18n.t('manageCategories'),
    );
    const progress = tree.root.findAll(
      node => node.props.accessibilityRole === 'progressbar',
    )[0];
    expect(progress.props.accessibilityValue).toMatchObject({
      now: 100,
      text: '125%',
    });
    expect(
      JSON.stringify(tree.root.findByType(CategoryTotals).props.items),
    ).toContain('"expenseCount":2');
    await act(async () => button('expenseAnalysis').props.onPress());
    expect(navigate).toHaveBeenLastCalledWith('analytics');
    await act(async () => button('toggleToYesterday').props.onPress());
    expect(api.getDashboard).toHaveBeenLastCalledWith('2026-11-22');
    expect(action('saveBudget')).toBeUndefined();
    expect(action('manageCategories')).toBeUndefined();
    expect(JSON.stringify(tree.toJSON())).toContain(
      i18n.t('yesterdayExpenses'),
    );
    const expenses = () =>
      tree.root.findAll(
        node =>
          typeof node.props.onPress === 'function' &&
          node.props.accessibilityLabel?.startsWith(i18n.t('editExpenseTitle')),
      );
    await act(async () => expenses()[0].props.onPress());
    expect(Alert.alert).toHaveBeenLastCalledWith(
      i18n.t('expenseEditForbidden'),
      '',
      expect.any(Array),
      expect.any(Object),
    );
    await act(async () =>
      expenses()
        .find(node =>
          node.props.accessibilityLabel.includes(formatMoney(7500, language)),
        )
        .props.onPress(),
    );
    expect(
      tree.root.findAllByType(Modal).some(modal => modal.props.visible),
    ).toBe(true);
    await act(async () => action('cancel').props.onPress());
    await act(async () => input('amountWithCurrency').props.onChangeText('5'));
    await act(async () => action('submit').props.onPress());
    expect(api.addExpense).toHaveBeenCalledWith(
      expect.objectContaining({ date: '2026-11-22', amountCents: 500 }),
    );
    expect(Alert.alert).toHaveBeenLastCalledWith(
      i18n.t('warning'),
      i18n.t('alertWarningYesterday'),
      expect.any(Array),
      expect.any(Object),
    );
    await act(async () => button('toggleToToday').props.onPress());
    expect(api.getDashboard).toHaveBeenLastCalledWith('2026-11-23');
    expect(action('saveBudget')).toBeDefined();
  },
);

test('analytics navigates periods, shows all-time totals and keeps the amount-only chart tooltip', async () => {
  const api = {
    getAnalytics: jest.fn(async (startDate, endDate) => ({
      startDate,
      endDate,
      totalAmountCents: 5000,
      expenseCount: 2,
      days: [{ date: endDate, amountCents: 5000 }],
      categoryTotals: [
        {
          categoryId: 1,
          categoryCode: 'MEAL',
          amountCents: 5000,
          expenseCount: 2,
        },
      ],
    })),
  };
  await render(<AnalyticsScreen api={api} />, 'en', 'dark');
  for (const key of [
    'activeDays',
    'expenseEntries',
    'dailyAverage',
    'totalSpent',
    'categoryBreakdown',
  ])
    expect(JSON.stringify(tree.toJSON())).toContain(i18n.t(key));
  expect(tree.root.findByType(CategoryTotals).props.items[0].sharePercent).toBe(
    100,
  );
  const daySpan = ([startDate, endDate]) => {
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [ey, em, ed] = endDate.split('-').map(Number);
    return Math.round((new Date(ey, em - 1, ed) - new Date(sy, sm - 1, sd)) / 86400000) + 1;
  };
  expect(daySpan(api.getAnalytics.mock.calls.at(-1))).toBe(7);
  await act(async () => button('monthlyAnalysis').props.onPress());
  const currentMonthRange = api.getAnalytics.mock.calls.at(-1);
  expect(daySpan(currentMonthRange)).toBe(30);
  await act(async () => button('previousMonth').props.onPress());
  const previousMonthRange = api.getAnalytics.mock.calls.at(-1);
  expect(daySpan(previousMonthRange)).toBe(30);
  expect(previousMonthRange[1] < currentMonthRange[0]).toBe(true);
  expect(button('nextMonth').props.disabled).toBe(false);
  await act(async () => button('nextMonth').props.onPress());
  expect(api.getAnalytics.mock.calls.at(-1)).toEqual(currentMonthRange);
  expect(button('nextMonth').props.disabled).toBe(true);
  await act(async () => button('allTimeAnalysis').props.onPress());
  expect(daySpan(api.getAnalytics.mock.calls.at(-1))).toBe(365);
  expect(button('previousMonth')).toBeUndefined();
  const slider = tree.root
    .findByType(TrendChart)
    .find(node => !!node.props.onResponderMove);
  await act(async () =>
    slider.props.onResponderMove({ nativeEvent: { locationX: 1000 } }),
  );
  const SvgText = require('react-native-svg').Text;
  const labels = tree.root.findByType(TrendChart).findAllByType(SvgText);
  expect(labels.at(-1).props.children).toBe(formatMoney(5000, 'en'));
});

test('analytics shows an empty state instead of an empty chart', async () => {
  await render(
    <AnalyticsScreen
      api={{ getAnalytics: async () => ({ expenseCount: 0 }) }}
    />,
  );
  expect(tree.root.findAllByType(TrendChart)).toHaveLength(0);
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('noAnalysisData'));
});

test('all-time analytics omits dense Circle nodes, renders active point on scrub, and ignores stale responses', async () => {
  const { Circle, Text: SvgText } = require('react-native-svg');
  const daySpan = ([startDate, endDate]) => {
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [ey, em, ed] = endDate.split('-').map(Number);
    return Math.round((new Date(ey, em - 1, ed) - new Date(sy, sm - 1, sd)) / 86400000) + 1;
  };
  let resolveAllTime;
  let delayAllTime = false;
  const api = {
    getAnalytics: jest.fn((startDate, endDate) => {
      if (daySpan([startDate, endDate]) === 365) {
        const payload = {
          startDate,
          endDate,
          earliestExpenseDate: startDate,
          totalAmountCents: 123400,
          expenseCount: 365,
          days: [{ date: startDate, amountCents: 100 }, { date: endDate, amountCents: 200 }],
          categoryTotals: [],
        };
        if (delayAllTime) {
          return new Promise(resolve => {
            resolveAllTime = () => resolve(payload);
          });
        }
        return Promise.resolve(payload);
      }
      return Promise.resolve({
        startDate,
        endDate,
        earliestExpenseDate: startDate,
        totalAmountCents: 5000,
        expenseCount: 1,
        days: [{ date: endDate, amountCents: 5000 }],
        categoryTotals: [],
      });
    }),
  };

  await render(<AnalyticsScreen api={api} />, 'en', 'light');
  await act(async () => button('allTimeAnalysis').props.onPress());
  const chart = tree.root.findByType(TrendChart);
  expect(chart.props.days).toHaveLength(365);
  expect(chart.findAllByType(Circle)).toHaveLength(0);
  expect(chart.findAllByType(SvgText).length).toBeLessThanOrEqual(6);

  const slider = chart.find(node => !!node.props.onResponderMove);
  await act(async () =>
    slider.props.onResponderMove({ nativeEvent: { locationX: 1000 } }),
  );
  expect(tree.root.findByType(TrendChart).findAllByType(Circle)).toHaveLength(1);

  // Switching back from all-time to weekly must never pass a 365-day array into TrendChart.
  await act(async () => button('weeklyAnalysis').props.onPress());
  expect(tree.root.findByType(TrendChart).props.days).toHaveLength(7);

  // Late all-time response arriving after switching back to weekly must be discarded.
  delayAllTime = true;
  await act(async () => {
    button('allTimeAnalysis').props.onPress();
  });
  await act(async () => button('weeklyAnalysis').props.onPress());
  await act(async () => resolveAllTime());
  expect(tree.root.findByType(TrendChart).props.days).toHaveLength(7);
  expect(JSON.stringify(tree.toJSON())).toContain(formatMoney(5000, 'en'));
});

test('tapping a category in breakdown filters the spending trend chart and toggles back to all', async () => {
  const api = {
    getAnalytics: jest.fn(async (startDate, endDate) => ({
      startDate,
      endDate,
      earliestExpenseDate: startDate,
      totalAmountCents: 3800,
      expenseCount: 3,
      days: [
        { date: startDate, amountCents: 1800, expenseCount: 1 },
        { date: endDate, amountCents: 2000, expenseCount: 2 },
      ],
      categoryTotals: [
        {
          categoryId: 1,
          categoryCode: 'MEAL',
          amountCents: 2600,
          expenseCount: 2,
        },
        {
          categoryId: 2,
          categoryCode: 'COMMUTE',
          amountCents: 1200,
          expenseCount: 1,
        },
      ],
      categoryDays: [
        {
          categoryId: 1,
          days: [
            { date: startDate, amountCents: 1800, expenseCount: 1 },
            { date: endDate, amountCents: 800, expenseCount: 1 },
          ],
        },
        {
          categoryId: 2,
          days: [{ date: endDate, amountCents: 1200, expenseCount: 1 }],
        },
      ],
    })),
  };

  await render(<AnalyticsScreen api={api} />, 'zh', 'dark');
  const initialDays = tree.root.findByType(TrendChart).props.days;
  expect(initialDays[0].amountCents).toBe(1800);
  expect(initialDays.at(-1).amountCents).toBe(2000);
  expect(button('showAllCategories')).toBeUndefined();

  await act(async () => button('categoryCommute').props.onPress());
  const commuteDays = tree.root.findByType(TrendChart).props.days;
  expect(commuteDays).toHaveLength(initialDays.length);
  expect(commuteDays[0].amountCents).toBe(0);
  expect(commuteDays.at(-1).amountCents).toBe(1200);
  expect(button('categoryCommute').props.accessibilityState.selected).toBe(true);
  expect(button('showAllCategories')).toBeDefined();
  expect(JSON.stringify(tree.toJSON())).toContain(
    i18n.t('spendingTrendByCategory', { category: i18n.t('categoryCommute') }),
  );

  // Switch directly to another category.
  await act(async () => button('categoryMeal').props.onPress());
  const mealDays = tree.root.findByType(TrendChart).props.days;
  expect(mealDays[0].amountCents).toBe(1800);
  expect(mealDays.at(-1).amountCents).toBe(800);
  expect(button('categoryMeal').props.accessibilityState.selected).toBe(true);
  expect(button('categoryCommute').props.accessibilityState.selected).toBe(
    false,
  );

  // Tapping the active category again restores all-category trend.
  await act(async () => button('categoryMeal').props.onPress());
  expect(tree.root.findByType(TrendChart).props.days).toEqual(initialDays);
  expect(button('showAllCategories')).toBeUndefined();

  // Selecting and clearing via showAllCategories button also restores all-category trend.
  await act(async () => button('categoryCommute').props.onPress());
  expect(button('showAllCategories')).toBeDefined();
  await act(async () => button('showAllCategories').props.onPress());
  expect(tree.root.findByType(TrendChart).props.days).toEqual(initialDays);
  expect(button('showAllCategories')).toBeUndefined();
});

test('analytics supports smooth horizontal swipe switching with neighbor prefetch and chart scrub coordination', async () => {
  const daySpan = (startDate, endDate) => {
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [ey, em, ed] = endDate.split('-').map(Number);
    return Math.round((new Date(ey, em - 1, ed) - new Date(sy, sm - 1, sd)) / 86400000) + 1;
  };
  const api = {
    getAnalytics: jest.fn(async (startDate, endDate) => ({
      startDate,
      endDate,
      earliestExpenseDate: startDate,
      totalAmountCents: daySpan(startDate, endDate) * 100,
      expenseCount: 1,
      days: [{ date: endDate, amountCents: 100, expenseCount: 1 }],
      categoryTotals: [
        {
          categoryId: 1,
          categoryCode: 'MEAL',
          amountCents: daySpan(startDate, endDate) * 100,
          expenseCount: 1,
        },
      ],
    })),
  };

  await render(<AnalyticsScreen api={api} />, 'zh', 'light');
  const pagerWrapper = () =>
    tree.root.find(
      node =>
        typeof node.props.onLayout === 'function' &&
        node.props.children?.props?.testID === 'analyticsPager',
    );
  const pager = () =>
    tree.root.find(
      node =>
        node.props.testID === 'analyticsPager' &&
        typeof node.props.onScroll === 'function' &&
        typeof node.props.onMomentumScrollEnd === 'function',
    );

  await act(async () =>
    pagerWrapper().props.onLayout({ nativeEvent: { layout: { width: 390 } } }),
  );
  expect(pager().props.scrollEnabled).toBe(true);
  expect(tree.root.findAllByType(TrendChart)).toHaveLength(1);
  expect(tree.root.findByType(TrendChart).props.days).toHaveLength(7);

  // Dragging toward monthly view prefetches the 30-day window and mounts the neighbor pane while sliding.
  await act(async () => pager().props.onScrollBeginDrag());
  await act(async () =>
    pager().props.onScroll({ nativeEvent: { contentOffset: { x: 180 } } }),
  );
  expect(
    api.getAnalytics.mock.calls.some(([s, e]) => daySpan(s, e) === 30),
  ).toBe(true);
  expect(tree.root.findAllByType(TrendChart)).toHaveLength(2);

  // Crossing halfway highlights monthly tab, and settling commits monthly view with only 1 active chart.
  await act(async () =>
    pager().props.onScroll({ nativeEvent: { contentOffset: { x: 240 } } }),
  );
  expect(button('monthlyAnalysis').props.accessibilityState.selected).toBe(true);
  await act(async () =>
    pager().props.onMomentumScrollEnd({
      nativeEvent: { contentOffset: { x: 390 } },
    }),
  );
  expect(tree.root.findAllByType(TrendChart)).toHaveLength(1);
  expect(tree.root.findByType(TrendChart).props.days).toHaveLength(30);

  // Swipe left again to all-time (365 days).
  await act(async () => pager().props.onScrollBeginDrag());
  await act(async () =>
    pager().props.onScroll({ nativeEvent: { contentOffset: { x: 600 } } }),
  );
  await act(async () =>
    pager().props.onMomentumScrollEnd({
      nativeEvent: { contentOffset: { x: 780 } },
    }),
  );
  expect(button('allTimeAnalysis').props.accessibilityState.selected).toBe(true);
  expect(tree.root.findAllByType(TrendChart)).toHaveLength(1);
  expect(tree.root.findByType(TrendChart).props.days).toHaveLength(365);

  // Swipe right back to weekly (7 days); cached week renders without a loading flash.
  await act(async () =>
    pager().props.onMomentumScrollEnd({
      nativeEvent: { contentOffset: { x: 0 } },
    }),
  );
  expect(button('weeklyAnalysis').props.accessibilityState.selected).toBe(true);
  expect(tree.root.findByType(TrendChart).props.days).toHaveLength(7);

  // Scrubbing TrendChart disables horizontal pager scroll until finger release.
  const chartSlider = tree.root
    .findByType(TrendChart)
    .find(node => !!node.props.onResponderGrant);
  await act(async () =>
    chartSlider.props.onResponderGrant({ nativeEvent: { locationX: 120 } }),
  );
  expect(pager().props.scrollEnabled).toBe(false);
  await act(async () => chartSlider.props.onResponderRelease());
  expect(pager().props.scrollEnabled).toBe(true);
});

test('category search, editing modal and deletion preserve Web interactions', async () => {
  jest.useFakeTimers();
  const api = {
    searchCategories: jest.fn(async query =>
      query === 'absent' ? [] : categories,
    ),
    updateCategory: jest.fn(async () => {}),
    deleteCategory: jest.fn(async () => {}),
  };
  await render(<CategoriesScreen api={api} />);
  await act(async () => jest.advanceTimersByTimeAsync(300));
  await act(async () => action('editCategory').props.onPress());
  expect(
    tree.root.findAllByType(Modal).some(modal => modal.props.visible),
  ).toBe(true);
  const fields = tree.root
    .findAllByType(TextInput)
    .filter(item => item.props.accessibilityLabel === i18n.t('categoryName'));
  expect(fields[0].props.value).toBe('');
  await act(async () => fields[1].props.onChangeText('晚餐'));
  await act(async () => action('saveCategory').props.onPress());
  expect(api.updateCategory).toHaveBeenCalledWith(1, { name: '晚餐' });
  await act(async () => action('deleteCategory').props.onPress());
  const confirmation = Alert.alert.mock.calls
    .at(-1)[2]
    .find(item => item.style === 'destructive');
  expect(api.deleteCategory).not.toHaveBeenCalled();
  await act(async () => confirmation.onPress());
  expect(api.deleteCategory).toHaveBeenCalledWith(1);
  await act(async () => input('categorySearch').props.onChangeText('absent'));
  await act(async () => jest.advanceTimersByTimeAsync(300));
  expect(api.searchCategories).toHaveBeenLastCalledWith('absent');
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('noCategoriesFound'));
});

test('yesterday accepts an expense without a historical budget', async () => {
  const api = {
    getCategories: async () => categories,
    getDashboard: async () => ({
      ...dashboard,
      budgetSet: false,
      expenses: [],
    }),
    addExpense: jest.fn(async () => ({ alerts: [] })),
  };
  await render(
    <FinanceScreen api={api} navigate={jest.fn()} date="2026-11-23" />,
  );
  await act(async () => button('toggleToYesterday').props.onPress());
  await act(async () =>
    input('amountWithCurrency').props.onChangeText('12.50'),
  );
  await act(async () => action('submit').props.onPress());
  expect(api.addExpense).toHaveBeenCalledWith(
    expect.objectContaining({ date: '2026-11-22', amountCents: 1250 }),
  );
});

test('finance settings entry returns to the financial page', async () => {
  const AppNavigator = require('../src/AppNavigator').default;
  const IconButton = require('../src/components/IconButton').default;
  const ToolboxFeatureRow =
    require('../src/screens/ToolboxFeatureRow').default;
  await render(
    <AppNavigator
      apis={{
        capabilities: async () => ({ features: ['personal-finance'] }),
        finance: {
          getCategories: async () => categories,
          getDashboard: async () => dashboard,
        },
      }}
    />,
  );
  await act(async () =>
    tree.root.findAllByType(ToolboxFeatureRow)[0].props.onPress(),
  );
  const icon = name =>
    tree.root.findAllByType(IconButton).find(item => item.props.icon === name);
  await act(async () => icon('settings').props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('appearance'));
  await act(async () => icon('back').props.onPress());
  expect(tree.root.findAllByType(BudgetOverview)).toHaveLength(1);
});

test.each(['zh', 'en'])(
  'renamed built-in category displays custom name across screens while untouched built-in stays localized in %s',
  async language => {
    jest.useFakeTimers();
    let list = [
      {
        id: 1,
        code: 'MEAL',
        name: '正餐',
        i18nKey: 'category.meal',
        active: true,
        notePolicy: 'OPTIONAL',
      },
      {
        id: 3,
        code: 'SNACK',
        name: '随心吃',
        i18nKey: 'category.snack',
        active: true,
        notePolicy: 'OPTIONAL',
      },
    ];
    const categoryApi = {
      searchCategories: jest.fn(async () => list),
      updateCategory: jest.fn(async (id, payload) => {
        const updated = {
          ...list.find(item => item.id === id),
          name: payload.name,
          i18nKey: null,
        };
        list = list.map(item => (item.id === id ? updated : item));
        return updated;
      }),
    };
    await render(<CategoriesScreen api={categoryApi} />, language, 'light');
    await act(async () => jest.advanceTimersByTimeAsync(300));
    expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('categorySnack'));
    expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('categoryMeal'));

    const editButtons = tree.root
      .findAllByType(Action)
      .filter(item => item.props.title === i18n.t('editCategory'));
    await act(async () => editButtons[1].props.onPress());
    const fields = tree.root
      .findAllByType(TextInput)
      .filter(item => item.props.accessibilityLabel === i18n.t('categoryName'));
    expect(fields[1].props.value).toBe(i18n.t('categorySnack'));
    await act(async () => fields[1].props.onChangeText('吃东西'));
    await act(async () => action('saveCategory').props.onPress());
    expect(categoryApi.updateCategory).toHaveBeenCalledWith(3, {
      name: '吃东西',
    });
    const renderedCategories = JSON.stringify(tree.toJSON());
    expect(renderedCategories).toContain('吃东西');
    expect(renderedCategories).not.toContain(i18n.t('categorySnack'));
    expect(renderedCategories).toContain(i18n.t('categoryMeal'));

    await act(async () => tree.unmount());
    tree = null;
    jest.useRealTimers();

    const sharedDashboard = {
      budgetSet: true,
      budgetAmountCents: 10000,
      totalAmountCents: 3000,
      remainingAmountCents: 7000,
      usagePercent: 30,
      expenses: [
        {
          id: 1,
          categoryId: 1,
          categoryCode: 'MEAL',
          categoryName: '正餐',
          categoryI18nKey: 'category.meal',
          amountCents: 1000,
          occurredAt: '2026-11-23T12:00:00+08:00',
        },
        {
          id: 2,
          categoryId: 3,
          categoryCode: 'SNACK',
          categoryName: '吃东西',
          categoryI18nKey: null,
          amountCents: 2000,
          occurredAt: '2026-11-23T15:00:00+08:00',
        },
      ],
      categoryTotals: [
        {
          categoryId: 3,
          categoryCode: 'SNACK',
          categoryName: '吃东西',
          categoryI18nKey: null,
          amountCents: 2000,
          expenseCount: 1,
        },
        {
          categoryId: 1,
          categoryCode: 'MEAL',
          categoryName: '正餐',
          categoryI18nKey: 'category.meal',
          amountCents: 1000,
          expenseCount: 1,
        },
      ],
    };
    await render(
      <FinanceScreen
        api={{
          getCategories: async () => list,
          getDashboard: async () => sharedDashboard,
        }}
        navigate={jest.fn()}
        date="2026-11-23"
      />,
      language,
      'light',
    );
    const renderedFinance = JSON.stringify(tree.toJSON());
    expect(renderedFinance).toContain('吃东西');
    expect(renderedFinance).not.toContain(i18n.t('categorySnack'));
    expect(renderedFinance).toContain(i18n.t('categoryMeal'));

    await act(async () => tree.unmount());
    tree = null;

    await render(
      <AnalyticsScreen
        api={{
          getAnalytics: async (startDate, endDate) => ({
            startDate,
            endDate,
            earliestExpenseDate: startDate,
            totalAmountCents: 3000,
            expenseCount: 2,
            days: [{ date: endDate, amountCents: 3000, expenseCount: 2 }],
            categoryTotals: sharedDashboard.categoryTotals,
          }),
        }}
      />,
      language,
      'light',
    );
    const renderedAnalytics = JSON.stringify(tree.toJSON());
    expect(renderedAnalytics).toContain('吃东西');
    expect(renderedAnalytics).not.toContain(i18n.t('categorySnack'));
    expect(renderedAnalytics).toContain(i18n.t('categoryMeal'));
  },
);
