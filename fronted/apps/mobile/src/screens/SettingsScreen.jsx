import React, { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { API_KEY_MASK } from '@mogo/mogo-agent-core';
import { usePreferences } from '../platform/PreferencesProvider';
import { Field, LinkRow, Page, Section } from '../components/Primitives';
import ChoiceField from '../components/ChoiceField';

const emptyAgentApi = {
  getSettings: async () => ({ apiKeyConfigured: false }),
  saveSettings: async apiKey => ({ apiKeyConfigured: Boolean(apiKey.trim()) }),
};

export default function SettingsScreen({
  agentApi = emptyAgentApi,
  navigate = () => {},
}) {
  const { t, i18n } = useTranslation();
  const { theme, update, colors } = usePreferences();
  const [apiKey, setApiKey] = useState('');
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const savedApiKeyRef = useRef(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    agentApi.getSettings()
      .then(settings => {
        if (active) setApiKeyConfigured(Boolean(settings.apiKeyConfigured));
      })
      .catch(() => {
        if (active) Alert.alert(t('mogoAgentSettingsLoadFailed'), '', [{ text: t('confirm') }], { cancelable: false });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [agentApi, t]);

  useEffect(() => {
    const value = apiKey.trim();
    if (loading || !value || value === savedApiKeyRef.current) return undefined;
    const timer = setTimeout(() => {
      agentApi.saveSettings(apiKey)
        .then(settings => {
          savedApiKeyRef.current = value;
          setApiKeyConfigured(Boolean(settings.apiKeyConfigured));
        })
        .catch(() => {
          Alert.alert(t('mogoAgentSettingsSaveFailed'), '', [{ text: t('confirm') }], { cancelable: false });
        });
    }, 500);
    return () => clearTimeout(timer);
  }, [apiKey, loading, agentApi, t]);

  return (
    <Page>
      <Section>
        <ChoiceField
          label={t('language')}
          value={i18n.language}
          onChange={value => update('language', value)}
          options={[
            { value: 'zh', label: t('languageZh') },
            { value: 'en', label: t('languageEn') },
          ]}
        />
        <ChoiceField
          label={t('appearance')}
          value={theme}
          onChange={value => update('theme', value)}
          options={[
            { value: 'light', label: t('lightTheme') },
            { value: 'dark', label: t('darkTheme') },
          ]}
        />
        <Field
          label={t('mogoAgentApiKey')}
          value={apiKey}
          onChangeText={setApiKey}
          placeholder={apiKeyConfigured && !apiKey ? API_KEY_MASK : t('mogoAgentApiKeyPlaceholder')}
          placeholderTextColor={apiKeyConfigured && !apiKey ? colors.text : colors.muted}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          editable={!loading}
        />
      </Section>
      <Section>
        <LinkRow
          title={t('dataManagement')}
          onPress={() => navigate('dataManagement')}
        />
      </Section>
    </Page>
  );
}
