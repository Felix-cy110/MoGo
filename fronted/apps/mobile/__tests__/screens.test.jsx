import React from 'react';
import renderer, { act } from 'react-test-renderer';
import {
  Alert,
  Appearance,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { pick } from '@react-native-documents/picker';
import Share from 'react-native-share';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_KEY_MASK } from '@mogo/mogo-agent-core';
import i18n, { resources } from '../src/platform/i18n';
import { PreferencesProvider } from '../src/platform/PreferencesProvider';
import HomeScreen from '../src/screens/HomeScreen';
import ToolboxFeatureRow from '../src/screens/ToolboxFeatureRow';
import ProfileScreen from '../src/screens/ProfileScreen';
import FinanceScreen from '../src/screens/personal-finance/FinanceScreen';
import AnalyticsScreen from '../src/screens/personal-finance/AnalyticsScreen';
import CategoriesScreen from '../src/screens/personal-finance/CategoriesScreen';
import SettingsScreen from '../src/screens/SettingsScreen';
import DataManagementScreen from '../src/screens/settings/DataManagementScreen';
import InvestmentManagementScreen from '../src/screens/InvestmentManagementScreen';
import MoGoAgentScreen from '../src/screens/MoGoAgentScreen';
import { Action, Label, LinkRow } from '../src/components/Primitives';

let tree;
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  tree = null;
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
const categories = [
  { id: 1, code: 'MEAL', name: '正餐', active: true, notePolicy: 'OPTIONAL' },
  { id: 4, code: 'OTHER', name: '其他', active: true, notePolicy: 'REQUIRED' },
  { id: 5, code: 'CUSTOM', name: '咖啡', active: true, notePolicy: 'OPTIONAL' },
];
const dashboard = {
  budgetSet: true,
  budgetAmountCents: 10000,
  totalAmountCents: 5000,
  remainingAmountCents: 5000,
  categoryTotals: [],
  expenses: [
    {
      id: 1,
      categoryCode: 'MEAL',
      categoryId: 1,
      categoryName: '正餐',
      note: null,
      amountCents: 5000,
      occurredAt: '2026-11-19T12:00:00+08:00',
    },
  ],
};

test.each([
  ['zh', 'light'],
  ['en', 'dark'],
  ['en', 'light'],
  ['zh', 'dark'],
])(
  'home, investment, profile, settings and analytics render in %s/%s',
  async (language, theme) => {
    const navigate = jest.fn();
    await render(
      <HomeScreen
        features={[
          'personal-finance',
          'investment-management',
          'mogo-agent',
        ]}
        navigate={navigate}
      />,
      language,
      theme,
    );
    const rows = tree.root.findAllByType(ToolboxFeatureRow);
    expect(rows[0].props.title).toBe(i18n.t('financeFeatureName'));
    expect(rows[0].props.description).toBe(
      i18n.t('financeFeatureDescription'),
    );
    expect(rows[1].props.title).toBe(i18n.t('leetcodeInterviewFeatureName'));
    expect(rows[1].props.description).toBe(
      i18n.t('leetcodeInterviewFeatureDescription'),
    );
    expect(rows[2].props.title).toBe(i18n.t('investmentManagementFeatureName'));
    expect(rows[2].props.description).toBe(
      i18n.t('investmentManagementFeatureDescription'),
    );
    expect(rows[3].props.title).toBe(i18n.t('mogoAgentFeatureName'));
    expect(rows[3].props.description).toBe(
      i18n.t('mogoAgentFeatureDescription'),
    );
    expect(rows.map(row => row.props.icon)).toEqual([
      'finance',
      'leetcode',
      'investment',
      'agent',
    ]);
    expect(rows.map(row => row.props.first)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    await act(async () => rows[3].props.onPress());
    expect(navigate).toHaveBeenCalledWith('mogoAgent');
    await act(async () => tree.unmount());
    await render(
      <InvestmentManagementScreen
        api={{ listTargets: async () => [] }}
        navigate={jest.fn()}
      />,
      language,
      theme,
    );
    expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('investmentEmpty'));
    await act(async () => tree.unmount());
    await render(<SettingsScreen />, language, theme);
    expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('appearance'));
    await act(async () => tree.unmount());
    await render(
      <ProfileScreen
        api={{
          getProfile: async () => ({ monthlyIncomeCents: 125050 }),
          saveProfile: jest.fn(),
        }}
      />,
      language,
      theme,
    );
    expect(
      tree.root
        .findAllByType(TextInput)
        .find(
          input =>
            input.props.accessibilityLabel === i18n.t('profileMonthlyIncome'),
        ).props.value,
    ).toBe('1250.50');
    await act(async () => tree.unmount());
    await render(
      <AnalyticsScreen
        api={{
          getAnalytics: async () => ({
            startDate: '2026-11-19',
            endDate: '2026-11-19',
            totalAmountCents: 5000,
            expenseCount: 1,
            days: [{ date: '2026-11-19', amountCents: 5000 }],
            categoryTotals: [],
          }),
        }}
      />,
      language,
      theme,
    );
    expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('spendingTrend'));
  },
);

test('profile saves optional monthly income and uses a modal', async () => {
  const api = {
    getProfile: async () => ({}),
    saveProfile: jest.fn(async payload => payload),
  };
  await render(<ProfileScreen api={api} />);
  const input = tree.root
    .findAllByType(TextInput)
    .find(
      item => item.props.accessibilityLabel === i18n.t('profileMonthlyIncome'),
    );
  await act(async () => input.props.onChangeText('1234.56'));
  await act(async () => tree.root.findByType(Action).props.onPress());
  expect(api.saveProfile).toHaveBeenCalledWith(
    expect.objectContaining({ monthlyIncomeCents: 123456, name: null }),
  );
  expect(Alert.alert).toHaveBeenCalledWith(
    i18n.t('profileSaved'),
    '',
    expect.any(Array),
    expect.any(Object),
  );
});

test.each([
  ['zh', 'light'],
  ['en', 'dark'],
])('MoGo Agent composer works in %s/%s', async (language, theme) => {
  const client = {
    getSettings: jest.fn(async () => ({ apiKeyConfigured: true })),
    createResponse: jest.fn(async ({ input }) => ({
      id: 'response-1',
      text: `${input}:回答`,
    })),
  };
  await render(<MoGoAgentScreen client={client} />, language, theme);
  expect(JSON.stringify(tree.toJSON())).toContain(
    i18n.t('mogoAgentWelcomeMessage'),
  );

  const input = tree.root
    .findAllByType(TextInput)
    .find(
      item =>
        item.props.accessibilityLabel === i18n.t('mogoAgentInputPlaceholder'),
    );
  const sendButton = () =>
    tree.root.find(
      item => item.props.accessibilityLabel === i18n.t('mogoAgentSend'),
    );

  expect(sendButton().props.disabled).toBe(true);
  await act(async () => input.props.onChangeText('整理今天的计划'));
  expect(sendButton().props.disabled).toBe(false);
  await act(async () => sendButton().props.onPress());
  expect(client.createResponse).toHaveBeenCalledWith({
    input: '整理今天的计划',
  });
  expect(JSON.stringify(tree.toJSON())).toContain('整理今天的计划');
  expect(JSON.stringify(tree.toJSON())).toContain('整理今天的计划:回答');
  expect(input.props.value).toBe('');
});

test('MoGo Agent ask_for_input supports an option and resumes the same turn', async () => {
  const client = {
    getSettings: jest.fn(async () => ({ apiKeyConfigured: true })),
    createResponse: jest.fn(async () => ({
      status: 'requires_input',
      id: null,
      text: '',
      providerTurns: [],
      inputRequest: {
        id: 'input-call-1',
        question: '选择方案',
        options: [
          { id: 'simple', label: '简洁方案' },
          { id: 'full', label: '完整方案' },
        ],
        allowCustomInput: true,
      },
    })),
    submitInput: jest.fn(async () => ({
      status: 'completed',
      id: 'response-2',
      text: '已按简洁方案继续',
      providerTurns: [],
      inputRequest: null,
    })),
  };
  await render(<MoGoAgentScreen client={client} />);
  const composer = tree.root.findByProps({
    accessibilityLabel: i18n.t('mogoAgentInputPlaceholder'),
  });
  await act(async () => composer.props.onChangeText('帮我选择'));
  await act(async () => tree.root.findByProps({
    accessibilityLabel: i18n.t('mogoAgentSend'),
  }).props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('选择方案');
  const options = tree.root.findAll(
    item => item.props.accessibilityRole === 'radio',
  );
  await act(async () => options[0].props.onPress());
  await act(async () => tree.root.findByProps({
    accessibilityLabel: i18n.t('mogoAgentInputSubmit'),
  }).props.onPress());
  expect(client.submitInput).toHaveBeenCalledWith({
    requestId: 'input-call-1',
    selectedOptionId: 'simple',
    customInput: null,
  });
  expect(JSON.stringify(tree.toJSON())).toContain('已按简洁方案继续');
});

test('MoGo Agent renders assistant Markdown without showing syntax markers', async () => {
  const client = {
    getSettings: jest.fn(async () => ({ apiKeyConfigured: true })),
    createResponse: jest.fn(async () => ({
      id: 'response-markdown',
      text: '## 结果\n\n- 第一项\n- 第二项\n\n**重点**\n\n```js\nconst value = 1;\n```',
    })),
  };
  await render(<MoGoAgentScreen client={client} />);
  const input = tree.root.findByProps({
    accessibilityLabel: i18n.t('mogoAgentInputPlaceholder'),
  });
  await act(async () => input.props.onChangeText('测试 Markdown'));
  const send = tree.root.find(
    item => item.props.accessibilityLabel === i18n.t('mogoAgentSend'),
  );
  await act(async () => send.props.onPress());

  const output = JSON.stringify(tree.toJSON());
  expect(output).toContain('结果');
  expect(output).toContain('第一项');
  expect(output).toContain('重点');
  expect(output).toContain('const value = 1;');
  expect(output).not.toContain('## 结果');
  expect(output).not.toContain('**重点**');
  expect(output).not.toContain('```js');
});

test('MoGo Agent restores the draft if the key is cleared after validation', async () => {
  const client = {
    getSettings: jest.fn(async () => ({ apiKeyConfigured: true })),
    createResponse: jest.fn(async () => {
      throw { code: 'MOGO_AGENT_API_KEY_REQUIRED' };
    }),
  };
  await render(<MoGoAgentScreen client={client} />);
  const input = tree.root.findByProps({
    accessibilityLabel: i18n.t('mogoAgentInputPlaceholder'),
  });
  await act(async () => input.props.onChangeText('你好'));
  const send = tree.root.find(
    item => item.props.accessibilityLabel === i18n.t('mogoAgentSend'),
  );
  await act(async () => send.props.onPress());
  expect(client.createResponse).toHaveBeenCalledWith({ input: '你好' });
  expect(input.props.value).toBe('你好');
  expect(tree.root.findAllByType(Label).some(label => label.props.children === '你好')).toBe(false);
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('mogoAgentApiKeyRequired'),
    '',
    expect.any(Array),
    expect.any(Object),
  );
});

test.each([
  ['zh', 'light'],
  ['en', 'dark'],
])('MoGo Agent blocks missing-key sends and preserves the draft in %s/%s', async (language, theme) => {
  const client = {
    getSettings: jest.fn(async () => ({ apiKeyConfigured: false })),
    createResponse: jest.fn(async () => ({ id: 'response-1', text: '回答' })),
  };
  await render(<MoGoAgentScreen client={client} />, language, theme);
  const input = tree.root.findByProps({ accessibilityLabel: i18n.t('mogoAgentInputPlaceholder') });
  const send = () => tree.root.findByProps({ accessibilityLabel: i18n.t('mogoAgentSend') });
  await act(async () => input.props.onChangeText(' 你好 '));
  await act(async () => send().props.onPress());
  expect(client.createResponse).not.toHaveBeenCalled();
  expect(input.props.value).toBe(' 你好 ');
  expect(send().props.disabled).toBe(false);
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('mogoAgentWelcomeMessage'));
  expect(tree.root.findAllByType(Label).some(label => label.props.children === '你好')).toBe(false);
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('mogoAgentApiKeyRequired'), '', expect.any(Array), expect.any(Object),
  );
  client.getSettings.mockResolvedValue({ apiKeyConfigured: true });
  await act(async () => input.props.onSubmitEditing());
  expect(client.getSettings).toHaveBeenCalledTimes(2);
  expect(client.createResponse).toHaveBeenCalledTimes(1);
  expect(client.createResponse).toHaveBeenCalledWith({ input: '你好' });
  expect(input.props.value).toBe('');
});

test('MoGo Agent leaves the draft intact when configuration cannot be read', async () => {
  const client = {
    getSettings: jest.fn(async () => { throw new Error('settings unavailable'); }),
    createResponse: jest.fn(),
  };
  await render(<MoGoAgentScreen client={client} />);
  const input = tree.root.findByProps({ accessibilityLabel: i18n.t('mogoAgentInputPlaceholder') });
  await act(async () => input.props.onChangeText('你好'));
  await act(async () => input.props.onSubmitEditing());
  expect(client.createResponse).not.toHaveBeenCalled();
  expect(input.props.value).toBe('你好');
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('mogoAgentWelcomeMessage'));
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('mogoAgentSettingsLoadFailed'), '', expect.any(Array), expect.any(Object),
  );
});

test('MoGo Agent prevents duplicate sends while checking the key and preserves newer draft edits', async () => {
  let resolveSettings;
  const client = {
    getSettings: jest.fn(() => new Promise(resolve => { resolveSettings = resolve; })),
    createResponse: jest.fn(async () => ({ id: 'response-1', text: '回答' })),
  };
  await render(<MoGoAgentScreen client={client} />);
  const input = tree.root.findByProps({ accessibilityLabel: i18n.t('mogoAgentInputPlaceholder') });
  await act(async () => input.props.onChangeText('你好'));
  const submit = input.props.onSubmitEditing;
  let pending;
  await act(async () => {
    pending = submit();
    await submit();
  });
  expect(client.getSettings).toHaveBeenCalledTimes(1);
  expect(client.createResponse).not.toHaveBeenCalled();
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('mogoAgentWelcomeMessage'));
  await act(async () => input.props.onChangeText('下一句'));
  await act(async () => {
    resolveSettings({ apiKeyConfigured: true });
    await pending;
  });
  expect(client.createResponse).toHaveBeenCalledTimes(1);
  expect(client.createResponse).toHaveBeenCalledWith({ input: '你好' });
  expect(input.props.value).toBe('下一句');
});

test('mobile settings saves the MoGo Agent API Key from a dialog', async () => {
  const agentApi = {
    getSettings: jest.fn(async () => ({ apiKeyConfigured: true })),
    saveSettings: jest.fn(async () => ({ apiKeyConfigured: true })),
  };
  await render(<SettingsScreen agentApi={agentApi} />);
  const apiKeyRow = tree.root
    .findAllByType(LinkRow)
    .find(row => row.props.title === i18n.t('mogoAgentApiKey'));
  expect(apiKeyRow.props.value).toBe(API_KEY_MASK);

  await act(async () => apiKeyRow.props.onPress());
  const input = tree.root.findByType(TextInput);
  expect(input.props.accessibilityLabel).toBe(i18n.t('mogoAgentApiKey'));
  expect(input.props.value).toBe('');
  expect(input.props.secureTextEntry).toBe(true);
  expect(input.props.placeholder).toBe(i18n.t('mogoAgentApiKeyPlaceholder'));

  await act(async () => input.props.onChangeText('next-key'));
  expect(agentApi.saveSettings).not.toHaveBeenCalled();
  const saveAction = tree.root
    .findAllByType(Action)
    .find(action => action.props.title === i18n.t('mogoAgentApiKeySave'));
  await act(async () => saveAction.props.onPress());

  expect(agentApi.saveSettings).toHaveBeenCalledWith('next-key');
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('mogoAgentApiKeySaved'),
    '',
    expect.any(Array),
    { cancelable: false },
  );
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
});

test('mobile settings keeps the API Key dialog open when saving fails', async () => {
  const agentApi = {
    getSettings: jest.fn(async () => ({ apiKeyConfigured: false })),
    saveSettings: jest.fn(async () => {
      throw new Error('save failed');
    }),
  };
  await render(<SettingsScreen agentApi={agentApi} />);
  const apiKeyRow = tree.root
    .findAllByType(LinkRow)
    .find(row => row.props.title === i18n.t('mogoAgentApiKey'));
  expect(apiKeyRow.props.value).toBe(i18n.t('mogoAgentApiKeyNotConfigured'));

  await act(async () => apiKeyRow.props.onPress());
  const input = tree.root.findByType(TextInput);
  expect(input.props.accessibilityLabel).toBe(i18n.t('mogoAgentApiKey'));
  await act(async () => input.props.onChangeText('retry-key'));
  const saveAction = tree.root
    .findAllByType(Action)
    .find(action => action.props.title === i18n.t('mogoAgentApiKeySave'));
  await act(async () => saveAction.props.onPress());

  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('mogoAgentSettingsSaveFailed'),
    '',
    expect.any(Array),
    { cancelable: false },
  );
  expect(tree.root.findByType(TextInput).props.value).toBe('retry-key');
});

test.each(['zh', 'en'])(
  'mobile settings validates, saves, clears, and handles cloud server failures in %s',
  async language => {
    await AsyncStorage.removeItem('mogo.cloud-server');
    await render(<SettingsScreen />, language, 'light');

    const findCloudRow = () =>
      tree.root
        .findAllByType(LinkRow)
        .find(row => row.props.title === i18n.t('cloudServer'));
    expect(findCloudRow().props.value).toBe(
      i18n.t('cloudServerNotConfigured'),
    );

    await act(async () => findCloudRow().props.onPress());
    const findInputs = () => tree.root.findAllByType(TextInput);
    expect(findInputs()[0].props.placeholder).toBeUndefined();
    expect(findInputs()[1].props.placeholder).toBeUndefined();
    const findAction = key =>
      tree.root
        .findAllByType(Action)
        .find(action => action.props.title === i18n.t(key));

    // Reject invalid IP inline without saving.
    await act(async () => findInputs()[0].props.onChangeText('999.1.1.1'));
    await act(async () => findInputs()[1].props.onChangeText('8080'));
    await act(async () => findAction('cloudServerSave').props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain(
      i18n.t('cloudServerIpInvalid'),
    );
    expect(await AsyncStorage.getItem('mogo.cloud-server')).toBeNull();

    // Reject invalid port inline without saving.
    await act(async () => findInputs()[0].props.onChangeText('192.168.1.20'));
    await act(async () => findInputs()[1].props.onChangeText('70000'));
    await act(async () => findAction('cloudServerSave').props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain(
      i18n.t('cloudServerPortInvalid'),
    );
    expect(await AsyncStorage.getItem('mogo.cloud-server')).toBeNull();

    // Save valid IPv4 + port.
    await act(async () => findInputs()[1].props.onChangeText('8080'));
    await act(async () => findAction('cloudServerSave').props.onPress());
    expect(Alert.alert).toHaveBeenLastCalledWith(
      i18n.t('cloudServerSaved'),
      '',
      expect.any(Array),
      { cancelable: false },
    );
    expect(findCloudRow().props.value).toBe('192.168.1.20:8080');
    expect(JSON.parse(await AsyncStorage.getItem('mogo.cloud-server'))).toEqual(
      { ip: '192.168.1.20', port: 8080 },
    );

    // Reopen prefilled and keep dialog open when storage fails.
    await act(async () => findCloudRow().props.onPress());
    expect(findInputs()[0].props.value).toBe('192.168.1.20');
    expect(findInputs()[1].props.value).toBe('8080');
    AsyncStorage.setItem.mockRejectedValueOnce(new Error('disk full'));
    await act(async () => findInputs()[0].props.onChangeText('10.0.0.8'));
    await act(async () => findAction('cloudServerSave').props.onPress());
    expect(Alert.alert).toHaveBeenLastCalledWith(
      i18n.t('cloudServerSaveFailed'),
      '',
      expect.any(Array),
      { cancelable: false },
    );
    expect(findInputs()).toHaveLength(2);

    // Clear configuration.
    await act(async () => findAction('cloudServerClear').props.onPress());
    expect(Alert.alert).toHaveBeenLastCalledWith(
      i18n.t('cloudServerCleared'),
      '',
      expect.any(Array),
      { cancelable: false },
    );
    expect(findCloudRow().props.value).toBe(
      i18n.t('cloudServerNotConfigured'),
    );
    expect(await AsyncStorage.getItem('mogo.cloud-server')).toBeNull();
  },
);

test('finance uses shared rules, sorts Other last and edits by pressing an expense', async () => {
  const api = {
    getCategories: async () => categories,
    getDashboard: async () => dashboard,
    addExpense: jest.fn(),
    updateExpense: jest.fn(),
    saveBudget: jest.fn(),
  };
  await render(
    <FinanceScreen api={api} navigate={jest.fn()} date="2026-11-19" />,
  );
  const ChoiceField = require('../src/components/ChoiceField').default;
  expect(tree.root.findByType(ChoiceField).props.options.at(-1).value).toBe(
    '4',
  );
  const expense = tree.root.findAll(
    node =>
      node.props.accessibilityLabel?.startsWith?.(i18n.t('editExpenseTitle')) &&
      node.props.onPress,
  )[0];
  await act(async () => expense.props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('editExpenseTitle'));
  expect(
    tree.root
      .findAllByType(TextInput)
      .some(input => input.props.value === '50.00'),
  ).toBe(true);
});

test('category protection and duplicate-name feedback use concise dialogs', async () => {
  jest.useFakeTimers();
  const api = {
    searchCategories: async () => categories,
    addCategory: jest.fn(async () => {
      throw { code: 'CATEGORY_NAME_EXISTS' };
    }),
  };
  await render(<CategoriesScreen api={api} />);
  await act(async () => jest.advanceTimersByTimeAsync(300));
  const edit = tree.root
    .findAllByType(Action)
    .filter(item => item.props.title === i18n.t('editCategory'))
    .at(-1);
  await act(async () => edit.props.onPress());
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('categoryEditForbidden'),
    '',
    expect.any(Array),
    expect.any(Object),
  );
  const name = tree.root
    .findAllByType(TextInput)
    .find(input => input.props.accessibilityLabel === i18n.t('categoryName'));
  await act(async () => name.props.onChangeText('咖啡'));
  await act(async () =>
    tree.root
      .findAllByType(Action)
      .find(item => item.props.title === i18n.t('addCategory'))
      .props.onPress(),
  );
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('categoryNameExists'),
    '',
    expect.any(Array),
    expect.any(Object),
  );
  jest.useRealTimers();
});

test('every mobile translation exists in both languages', () => {
  expect(Object.keys(resources.zh.translation).sort()).toEqual(
    Object.keys(resources.en.translation).sort(),
  );
});

test('legacy system theme is replaced by the scheduled appearance', async () => {
  const setColorScheme = jest.spyOn(Appearance, 'setColorScheme');
  await render(<SettingsScreen />, 'zh', 'system');
  const hour = new Date().getHours();
  expect(setColorScheme).toHaveBeenLastCalledWith(
    hour >= 18 || hour < 8 ? 'dark' : 'light',
  );
});

test('mobile settings opens data management before export and import', async () => {
  const navigate = jest.fn();
  await render(<SettingsScreen navigate={navigate} />);
  const rows = tree.root.findAllByType(LinkRow);
  expect(rows.map(row => row.props.title)).toContain(i18n.t('dataManagement'));
  expect(rows.map(row => row.props.title)).not.toContain(i18n.t('exportData'));
  await act(async () =>
    rows
      .find(row => row.props.title === i18n.t('dataManagement'))
      .props.onPress(),
  );
  expect(navigate).toHaveBeenCalledWith('dataManagement');
});

test('mobile data management exports and imports encrypted backup files', async () => {
  const api = {
    exportData: jest.fn(async () => ({
      fileName: 'mogo-backup.mogo',
      content: 'MOGO-BACKUP/1\nencrypted',
    })),
    writeBackupFile: jest.fn(async () => 'file:///mogo-backup.mogo'),
    readBackupFile: jest.fn(async () => 'MOGO-BACKUP/1\nencrypted'),
    importData: jest.fn(async () => ({
      databaseImported: false,
      profileImported: false,
    })),
  };
  await render(<DataManagementScreen api={api} />);
  const link = title =>
    tree.root.findAllByType(LinkRow).find(item => item.props.title === title);
  const action = title =>
    tree.root.findAllByType(Action).find(item => item.props.title === title);
  await act(async () => link(i18n.t('exportData')).props.onPress());
  const passwordInputs = tree.root.findAllByType(TextInput);
  await act(async () =>
    passwordInputs[0].props.onChangeText('backup-password'),
  );
  await act(async () =>
    passwordInputs[1].props.onChangeText('backup-password'),
  );
  await act(async () => action(i18n.t('confirmExport')).props.onPress());
  expect(api.exportData).toHaveBeenCalledWith('backup-password');
  expect(Share.open).toHaveBeenCalledWith(
    expect.objectContaining({ url: 'file:///mogo-backup.mogo' }),
  );
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('backupExported'),
    '',
    expect.any(Array),
    expect.any(Object),
  );

  pick.mockResolvedValue([
    {
      uri: 'content://backup',
      name: 'mogo-backup.mogo',
      size: 120,
    },
  ]);
  await act(async () => link(i18n.t('importData')).props.onPress());
  await act(async () =>
    tree.root
      .findByProps({ accessibilityLabel: i18n.t('backupPassword') })
      .props.onChangeText('backup-password'),
  );
  const policies = tree.root.findAll(
    item =>
      item.props.accessibilityRole === 'radio' &&
      typeof item.props.onPress === 'function',
  );
  await act(async () => policies[1].props.onPress());
  await act(async () => action(i18n.t('confirmImport')).props.onPress());
  expect(api.importData).toHaveBeenCalledWith({
    content: 'MOGO-BACKUP/1\nencrypted',
    password: 'backup-password',
    conflictPolicy: 'KEEP_EXISTING',
  });
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('backupKeptExisting'),
    '',
    expect.any(Array),
    expect.any(Object),
  );
});

test('finance requires Other notes and shows budget alerts after insertion', async () => {
  const api = {
    getCategories: async () => categories,
    getDashboard: async () => dashboard,
    saveBudget: jest.fn(async () => {}),
    addExpense: jest.fn(async () => ({
      alerts: [{ thresholdPercent: 100, messageKey: 'alert.budget.exceeded' }],
    })),
  };
  await render(
    <FinanceScreen api={api} navigate={jest.fn()} date="2026-11-19" />,
  );
  const ChoiceField = require('../src/components/ChoiceField').default;
  await act(async () =>
    tree.root.findAllByType(TextInput)[1].props.onChangeText('80.00'),
  );
  await act(async () => tree.root.findByType(ChoiceField).props.onChange('4'));
  const submit = () =>
    tree.root
      .findAllByType(Action)
      .find(item => item.props.title === i18n.t('submit'))
      .props.onPress();
  await act(async () => submit());
  expect(api.saveBudget).not.toHaveBeenCalled();
  expect(api.addExpense).not.toHaveBeenCalled();
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('noteRequired'),
    '',
    expect.any(Array),
    expect.any(Object),
  );
  await act(async () =>
    tree.root.findAllByType(TextInput)[2].props.onChangeText('说明'),
  );
  await act(async () => submit());
  expect(api.saveBudget).toHaveBeenCalledWith('2026-11-19', 10000);
  expect(api.saveBudget.mock.invocationCallOrder[0]).toBeLessThan(
    api.addExpense.mock.invocationCallOrder[0],
  );
  expect(api.addExpense).toHaveBeenCalledWith(
    expect.objectContaining({
      date: '2026-11-19',
      amountCents: 8000,
      categoryId: 4,
      note: '说明',
    }),
  );
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('warning'),
    i18n.t('alertExceeded'),
    expect.any(Array),
    expect.any(Object),
  );
});

test('finance defaults empty daily budget to zero when saving, adding, and editing expenses', async () => {
  const zeroBudgetDashboard = {
    ...dashboard,
    budgetSet: false,
    budgetAmountCents: 0,
    remainingAmountCents: 0,
    usagePercent: 0,
  };
  const api = {
    getCategories: async () => categories,
    getDashboard: async () => zeroBudgetDashboard,
    saveBudget: jest.fn(async () => {}),
    addExpense: jest.fn(async () => ({ alerts: [] })),
    updateExpense: jest.fn(async () => ({ alerts: [] })),
  };
  await render(
    <FinanceScreen api={api} navigate={jest.fn()} date="2026-11-19" />,
  );

  // Saving empty budget persists 0.
  const saveBudgetBtn = () =>
    tree.root
      .findAllByType(Action)
      .find(item => item.props.title === i18n.t('saveBudget'))
      .props.onPress();
  await act(async () => saveBudgetBtn());
  expect(api.saveBudget).toHaveBeenLastCalledWith('2026-11-19', 0);

  // Negative budget is rejected before calling the API.
  await act(async () =>
    tree.root.findAllByType(TextInput)[0].props.onChangeText('-10'),
  );
  await act(async () => saveBudgetBtn());
  expect(api.saveBudget).toHaveBeenCalledTimes(1);
  expect(Alert.alert).toHaveBeenLastCalledWith(
    i18n.t('validationError'),
    '',
    expect.any(Array),
    expect.any(Object),
  );

  // Clearing budget and adding an expense saves budget as 0 first, then inserts the expense.
  await act(async () =>
    tree.root.findAllByType(TextInput)[0].props.onChangeText(''),
  );
  await act(async () =>
    tree.root.findAllByType(TextInput)[1].props.onChangeText('25.00'),
  );
  const submit = () =>
    tree.root
      .findAllByType(Action)
      .find(item => item.props.title === i18n.t('submit'))
      .props.onPress();
  await act(async () => submit());
  expect(api.saveBudget).toHaveBeenLastCalledWith('2026-11-19', 0);
  expect(api.saveBudget).toHaveBeenCalledTimes(2);
  expect(api.addExpense).toHaveBeenCalledWith(
    expect.objectContaining({
      date: '2026-11-19',
      amountCents: 2500,
      categoryId: 1,
    }),
  );

  // Editing an existing expense on a zero-budget day succeeds without budgetMissing.
  const expenseRow = tree.root.findAll(
    node =>
      node.props.accessibilityLabel?.startsWith?.(i18n.t('editExpenseTitle')) &&
      node.props.onPress,
  )[0];
  await act(async () => expenseRow.props.onPress());
  const updateBtn = () =>
    tree.root
      .findAllByType(Action)
      .find(item => item.props.title === i18n.t('updateExpense'))
      .props.onPress();
  await act(async () => updateBtn());
  expect(api.updateExpense).toHaveBeenCalledWith(
    1,
    expect.objectContaining({ amountCents: 5000, categoryId: 1 }),
  );
});

test('failed profile loading never exposes an editable empty form', async () => {
  await render(
    <ProfileScreen
      api={{
        getProfile: async () => {
          throw { code: 'PROFILE_READ_FAILED' };
        },
      }}
    />,
  );
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
  expect(
    tree.root.findAllByType(Action).map(action => action.props.title),
  ).toEqual([i18n.t('profileRetry')]);
});

test.each([
  ['ios', 'zh', 'light'],
  ['ios', 'en', 'dark'],
  ['android', 'zh', 'dark'],
  ['android', 'en', 'light'],
])('agent composer avoids the keyboard on %s in %s/%s', async (platform, language, theme) => {
  jest.replaceProperty(Platform, 'OS', platform);
  const listeners = new Map();
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
  const dismissSpy = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
  jest.spyOn(Keyboard, 'addListener').mockImplementation((name, callback) => {
    listeners.set(name, callback);
    return { remove: () => listeners.delete(name) };
  });
  const AppNavigator = require('../src/AppNavigator').default;
  const IconButton = require('../src/components/IconButton').default;
  await render(
    <AppNavigator
      apis={{ capabilities: async () => ({ features: ['mogo-agent'] }) }}
    />,
    language,
    theme,
  );
  await act(async () => tree.root.findAllByType(ToolboxFeatureRow)
    .find(row => row.props.title === i18n.t('mogoAgentFeatureName')).props.onPress());
  const avoidanceViews = tree.root.findAllByType(KeyboardAvoidingView);
  expect(avoidanceViews).toHaveLength(1);
  const avoidance = avoidanceViews[0];
  // The header, safe areas and composer must share the screen's coordinate space.
  expect(avoidance.findByType(SafeAreaView).findByType(TextInput)).toBeDefined();
  const container = () => avoidance.findAllByType(View)[0];
  const padding = () => StyleSheet.flatten(container().props.style).paddingBottom;
  const layout = async height => act(async () => container().props.onLayout({
    persist: () => {},
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
  }));
  const showEvent = platform === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
  const hideEvent = platform === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
  const show = async screenY => act(async () => listeners.get(showEvent)({
    duration: 0,
    endCoordinates: { screenX: 0, screenY, width: 390, height: 844 - screenY },
  }));
  await layout(844);
  await show(510);
  expect(padding()).toBe(334);
  await show(460);
  expect(padding()).toBe(384);
  if (platform === 'android') {
    // adjustResize can also shrink the native window; don't reserve its space twice.
    await layout(460);
    expect(padding()).toBe(0);
    await show(460);
    expect(padding()).toBe(0);
  }
  await act(async () => listeners.get(hideEvent)());
  await layout(844);
  expect(padding()).toBe(0);
  await show(510);
  expect(padding()).toBe(334);
  await act(async () => tree.root.findAllByType(IconButton)
    .find(button => button.props.label === i18n.t('back')).props.onPress());
  expect(dismissSpy).toHaveBeenCalled();
  await act(async () => listeners.get(hideEvent)());
  expect(padding()).toBe(0);
  await act(async () => tree.unmount());
  tree = null;
  expect(listeners.size).toBe(0);
});

test.each(['ios', 'android'])(
  'finance inputs avoid the keyboard and scroll into view on %s',
  async platform => {
    jest.replaceProperty(Platform, 'OS', platform);
    const listeners = new Map();
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
    const dismissSpy = jest
      .spyOn(Keyboard, 'dismiss')
      .mockImplementation(() => {});
    jest
      .spyOn(Keyboard, 'addListener')
      .mockImplementation((name, callback) => {
        if (!listeners.has(name)) listeners.set(name, new Set());
        const bucket = listeners.get(name);
        bucket.add(callback);
        return {
          remove: () => {
            bucket.delete(callback);
            if (!bucket.size) listeners.delete(name);
          },
        };
      });
    const emitKeyboard = async (name, payload) => {
      const callbacks = [...(listeners.get(name) || [])];
      await act(async () => {
        callbacks.forEach(callback => callback(payload));
      });
    };
    const frames = [];
    jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation(callback => {
        frames.push(callback);
        return frames.length;
      });
    jest.spyOn(global, 'cancelAnimationFrame').mockImplementation(() => {});
    const flushFrames = async () => {
      await act(async () => {
        while (frames.length) {
          const cb = frames.shift();
          cb();
        }
      });
    };

    const AppNavigator = require('../src/AppNavigator').default;
    const IconButton = require('../src/components/IconButton').default;
    const FormDialog = require('../src/components/FormDialog').default;
    const KeyboardAwareScrollView =
      require('../src/components/KeyboardAwareScrollView').default;
    await render(
      <AppNavigator
        apis={{
          capabilities: async () => ({ features: ['personal-finance'] }),
          finance: {
            getCategories: async () => categories,
            getDashboard: async () => dashboard,
            addExpense: jest.fn(),
            updateExpense: jest.fn(),
            saveBudget: jest.fn(),
          },
        }}
      />,
      'zh',
      'light',
    );
    await act(async () =>
      tree.root
        .findAllByType(ToolboxFeatureRow)
        .find(row => row.props.title === i18n.t('financeFeatureName'))
        .props.onPress(),
    );

    const avoidanceViews = tree.root.findAllByType(KeyboardAvoidingView);
    expect(avoidanceViews).toHaveLength(1);
    const avoidance = avoidanceViews[0];
    expect(avoidance.props.enabled).not.toBe(false);
    expect(avoidance.props.behavior).toBe('padding');
    expect(
      avoidance.findByType(SafeAreaView).findAllByType(TextInput).length,
    ).toBeGreaterThanOrEqual(3);

    const container = () => avoidance.findAllByType(View)[0];
    const padding = () =>
      StyleSheet.flatten(container().props.style).paddingBottom;
    const layout = async height =>
      act(async () =>
        container().props.onLayout({
          persist: () => {},
          nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
        }),
      );
    const showEvent =
      platform === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      platform === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = async screenY =>
      emitKeyboard(showEvent, {
        duration: 0,
        endCoordinates: {
          screenX: 0,
          screenY,
          width: 390,
          height: 844 - screenY,
        },
      });

    await layout(844);
    await show(500);
    expect(padding()).toBe(344);
    if (platform === 'android') {
      await layout(500);
      expect(padding()).toBe(0);
    }

    // Focus the multiline note input currently covered by the keyboard (bottom 620 > 500).
    const scrollInstance = tree.root
      .findByType(KeyboardAwareScrollView)
      .findByType(ScrollView).instance;
    const scrollTo = jest.fn();
    scrollInstance.scrollTo = scrollTo;
    scrollInstance.measureInWindow = cb => cb(0, 107, 390, 393);

    const noteInput = tree.root
      .findAllByType(TextInput)
      .find(input => input.props.multiline);
    const amountInput = tree.root
      .findAllByType(TextInput)
      .find(
        input =>
          input.props.keyboardType === 'decimal-pad' && !input.props.value,
      );
    noteInput.instance.measureInWindow = cb => cb(16, 540, 358, 80);
    amountInput.instance.measureInWindow = cb => cb(16, 490, 358, 40);

    await act(async () => noteInput.props.onFocus());
    await flushFrames();
    expect(scrollTo).toHaveBeenCalledWith({ y: 144, animated: true });

    // Moving focus to another input while the keyboard stays open scrolls it above the keyboard too.
    scrollTo.mockClear();
    await act(async () => amountInput.props.onFocus());
    await flushFrames();
    expect(scrollTo).toHaveBeenCalledWith({ y: 198, animated: true });

    // Edit expense dialog also enables padding avoidance on both iOS and Android.
    const expense = tree.root.findAll(
      node =>
        node.props.accessibilityLabel?.startsWith?.(
          i18n.t('editExpenseTitle'),
        ) && node.props.onPress,
    )[0];
    await act(async () => expense.props.onPress());
    const dialog = tree.root.findByType(FormDialog);
    expect(dialog.findByType(KeyboardAvoidingView).props.behavior).toBe(
      'padding',
    );
    expect(dialog.findByType(KeyboardAwareScrollView)).toBeDefined();

    await emitKeyboard(hideEvent);
    await layout(844);
    await act(async () =>
      tree.root
        .findAllByType(IconButton)
        .find(button => button.props.label === i18n.t('back'))
        .props.onPress(),
    );
    expect(dismissSpy).toHaveBeenCalled();
    expect(padding()).toBe(0);
    await act(async () => tree.unmount());
    tree = null;
    expect(listeners.size).toBe(0);
  },
);

test('KeyboardAwareScrollView scrolls raw TextInput, ignores modal inputs, and AgentInputModal avoids keyboard', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const listeners = new Map();
  jest.spyOn(Keyboard, 'addListener').mockImplementation((name, callback) => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    const bucket = listeners.get(name);
    bucket.add(callback);
    return {
      remove: () => {
        bucket.delete(callback);
        if (!bucket.size) listeners.delete(name);
      },
    };
  });
  const frames = [];
  jest.spyOn(global, 'requestAnimationFrame').mockImplementation(callback => {
    frames.push(callback);
    return frames.length;
  });
  jest.spyOn(global, 'cancelAnimationFrame').mockImplementation(() => {});
  const flushFrames = async () => {
    await act(async () => {
      while (frames.length) frames.shift()();
    });
  };
  const emitKeyboard = async (name, payload) => {
    const callbacks = [...(listeners.get(name) || [])];
    await act(async () => {
      callbacks.forEach(callback => callback(payload));
    });
  };

  const KeyboardAwareScrollView =
    require('../src/components/KeyboardAwareScrollView').default;
  const { AgentInputModal } = require('../src/components/AgentInputModal');

  await render(
    <KeyboardAwareScrollView>
      <TextInput accessibilityLabel="raw-input" />
    </KeyboardAwareScrollView>,
  );

  const scrollInstance = tree.root.findByType(ScrollView).instance;
  const rawInput = tree.root.findByType(TextInput).instance;
  const scrollTo = jest.fn();
  const innerView = {};
  scrollInstance.scrollTo = scrollTo;
  scrollInstance.measureInWindow = cb => cb(0, 100, 390, 400);
  scrollInstance.getInnerViewRef = () => innerView;
  rawInput.measureInWindow = cb => cb(16, 520, 358, 44);
  rawInput.measureLayout = jest.fn((target, onSuccess) => {
    expect(target).toBe(innerView);
    onSuccess();
  });

  const focusedSpy = jest
    .spyOn(TextInput.State, 'currentlyFocusedInput')
    .mockReturnValue(rawInput);

  await emitKeyboard('keyboardWillShow', {
    endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 344 },
  });
  await flushFrames();
  expect(rawInput.measureLayout).toHaveBeenCalled();
  expect(scrollTo).toHaveBeenCalledWith({ y: 88, animated: true });

  // Input belonging to a separate Modal window must not scroll the background ScrollView.
  scrollTo.mockClear();
  const modalInput = {
    measureInWindow: cb => cb(16, 560, 358, 44),
    measureLayout: jest.fn((_target, _onSuccess, onFail) => onFail()),
  };
  focusedSpy.mockReturnValue(modalInput);
  await emitKeyboard('keyboardWillShow', {
    endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 344 },
  });
  await flushFrames();
  expect(modalInput.measureLayout).toHaveBeenCalled();
  expect(scrollTo).not.toHaveBeenCalled();

  await act(async () => tree.unmount());
  tree = null;
  expect(listeners.size).toBe(0);

  await render(
    <AgentInputModal
      request={{
        id: 'req-1',
        question: '确认选项',
        options: [],
        allowCustomInput: true,
      }}
      submitting={false}
      onSubmit={jest.fn()}
    />,
  );
  expect(tree.root.findByType(KeyboardAvoidingView).props.behavior).toBe(
    'padding',
  );
  expect(tree.root.findByType(KeyboardAwareScrollView)).toBeDefined();
});

test('navigation honors native capabilities and returns from investment settings', async () => {
  const AppNavigator = require('../src/AppNavigator').default;
  await render(
    <AppNavigator
      apis={{
        capabilities: async () => ({
          features: ['investment-management', 'mogo-agent'],
        }),
        investment: { listTargets: async () => [] },
      }}
    />,
  );
  expect(
    tree.root.findAllByType(ToolboxFeatureRow).map(row => row.props.title),
  ).toEqual([
    i18n.t('leetcodeInterviewFeatureName'),
    i18n.t('investmentManagementFeatureName'),
    i18n.t('mogoAgentFeatureName'),
  ]);
  const IconButton = require('../src/components/IconButton').default;
  expect(
    tree.root.findAllByType(IconButton).map(button => button.props.label),
  ).not.toContain(i18n.t('userProfile'));
  expect(
    tree.root
      .findAllByType(IconButton)
      .find(button => button.props.label === i18n.t('settings')).props.outlined,
  ).toBe(true);
  await act(async () =>
    tree.root
      .findAllByType(ToolboxFeatureRow)
      .find(
        row => row.props.title === i18n.t('investmentManagementFeatureName'),
      )
      .props.onPress(),
  );
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('investmentEmpty'));
  await act(async () =>
    tree.root
      .findAllByType(IconButton)
      .find(button => button.props.label === i18n.t('settings'))
      .props.onPress(),
  );
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('appearance'));
  await act(async () =>
    tree.root
      .findAllByType(LinkRow)
      .find(row => row.props.title === i18n.t('dataManagement'))
      .props.onPress(),
  );
  expect(tree.root.findAllByType(LinkRow).map(row => row.props.title)).toEqual([
    i18n.t('exportData'),
    i18n.t('importData'),
  ]);
  const back = () =>
    tree.root
      .findAllByType(IconButton)
      .find(button => button.props.label === i18n.t('back'))
      .props.onPress();
  await act(async () => back());
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('appearance'));
  await act(async () => back());
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('investmentEmpty'));
  await act(async () => back());
  expect(
    tree.root.findAllByType(ToolboxFeatureRow).map(row => row.props.title),
  ).toContain(i18n.t('investmentManagementFeatureName'));
});

test('profile entry stays available across navigated top bars and returns to the source page', async () => {
  const AppNavigator = require('../src/AppNavigator').default;
  const IconButton = require('../src/components/IconButton').default;
  await render(
    <AppNavigator
      apis={{
        capabilities: async () => ({
          features: ['investment-management', 'user-profile'],
        }),
        investment: { listTargets: async () => [] },
        profile: {
          getProfile: async () => ({}),
          saveProfile: jest.fn(),
        },
      }}
    />,
  );
  const icon = name =>
    tree.root.findAllByType(IconButton).find(item => item.props.icon === name);

  expect(icon('user').props.outlined).toBe(true);
  await act(async () =>
    tree.root
      .findAllByType(ToolboxFeatureRow)
      .find(
        row => row.props.title === i18n.t('investmentManagementFeatureName'),
      )
      .props.onPress(),
  );
  expect(icon('user').props.outlined).toBe(false);

  await act(async () => icon('user').props.onPress());
  expect(icon('user')).toBeUndefined();
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('profileSave'));
  await act(async () => icon('back').props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain(i18n.t('investmentEmpty'));

  await act(async () => icon('settings').props.onPress());
  expect(icon('user')).toBeDefined();
  await act(async () =>
    tree.root
      .findAllByType(LinkRow)
      .find(row => row.props.title === i18n.t('dataManagement'))
      .props.onPress(),
  );
  expect(icon('user')).toBeDefined();

  await act(async () => icon('user').props.onPress());
  await act(async () => icon('back').props.onPress());
  expect(tree.root.findAllByType(LinkRow).map(row => row.props.title)).toEqual([
    i18n.t('exportData'),
    i18n.t('importData'),
  ]);
});
