import React from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { usePreferences } from '../platform/PreferencesProvider';
import { Field, Label, LinkRow, Page, Section } from '../components/Primitives';
import ChoiceField from '../components/ChoiceField';
export default function SettingsScreen({
  apiKey = '',
  onApiKeyChange = () => {},
  navigate = () => {},
}) {
  const { t, i18n } = useTranslation();
  const { theme, update } = usePreferences();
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
          onChangeText={onApiKeyChange}
          placeholder={t('mogoAgentApiKeyPlaceholder')}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Label muted style={styles.apiKeyHint}>
          {t('mogoAgentApiKeyHint')}
        </Label>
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
});
