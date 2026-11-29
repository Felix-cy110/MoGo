import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { usePreferences } from '../platform/PreferencesProvider';
import { Action, Field, Label, LinkRow, Page, Section } from '../components/Primitives';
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
  const { theme, update } = usePreferences();
  const [apiKey, setApiKey] = useState('');
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);
  const [loading, setLoading] = useState(true);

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

  const saveApiKey = async () => {
    try {
      const settings = await agentApi.saveSettings(apiKey);
      setApiKey('');
      setApiKeyConfigured(Boolean(settings.apiKeyConfigured));
      Alert.alert(t('mogoAgentApiKeySaved'), '', [{ text: t('confirm') }], { cancelable: false });
    } catch {
      Alert.alert(t('mogoAgentSettingsSaveFailed'), '', [{ text: t('confirm') }], { cancelable: false });
    }
  };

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
          placeholder={t(apiKeyConfigured ? 'mogoAgentApiKeyReplacePlaceholder' : 'mogoAgentApiKeyPlaceholder')}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          editable={!loading}
        />
        {apiKeyConfigured && (
          <Label style={styles.apiKeyStatus}>
            {t('mogoAgentApiKeyConfigured')}
          </Label>
        )}
        <Label muted style={styles.apiKeyHint}>
          {t('mogoAgentApiKeyHint')}
        </Label>
        <Action
          title={t('mogoAgentApiKeySave')}
          onPress={saveApiKey}
          disabled={loading || !apiKey.trim()}
          variant="primary"
          style={styles.saveApiKey}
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

const styles = StyleSheet.create({
  apiKeyHint: {
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 10,
    fontSize: 12,
    lineHeight: 18,
  },
  apiKeyStatus: {
    paddingHorizontal: 12,
    paddingTop: 4,
    fontSize: 12,
    lineHeight: 18,
  },
  saveApiKey: {
    marginHorizontal: 12,
    marginBottom: 12,
  },
});
