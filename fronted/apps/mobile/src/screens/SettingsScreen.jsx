import React, { useEffect } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { API_KEY_MASK } from '@mogo/mogo-agent-core';
import { useAgentApiKeySettings } from '@mogo/mogo-agent-react';
import { usePreferences } from '../platform/PreferencesProvider';
import FormDialog from '../components/FormDialog';
import { Action, Field, LinkRow, Page, Section } from '../components/Primitives';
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
  const {
    configured,
    loading,
    loadFailed,
    editorOpen,
    draft,
    saving,
    openEditor,
    closeEditor,
    updateDraft,
    save,
    dismissLoadError,
  } = useAgentApiKeySettings({ api: agentApi });

  useEffect(() => {
    if (!loadFailed) return;
    Alert.alert(
      t('mogoAgentSettingsLoadFailed'),
      '',
      [{ text: t('confirm'), onPress: dismissLoadError }],
      { cancelable: false },
    );
  }, [dismissLoadError, loadFailed, t]);

  const saveApiKey = async () => {
    if (await save()) {
      Alert.alert(t('mogoAgentApiKeySaved'), '', [{ text: t('confirm') }], { cancelable: false });
      return;
    }
    Alert.alert(t('mogoAgentSettingsSaveFailed'), '', [{ text: t('confirm') }], { cancelable: false });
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
        <LinkRow
          title={t('mogoAgentApiKey')}
          value={configured ? API_KEY_MASK : t('mogoAgentApiKeyNotConfigured')}
          disabled={loading}
          onPress={openEditor}
        />
      </Section>
      <Section>
        <LinkRow
          title={t('dataManagement')}
          onPress={() => navigate('dataManagement')}
        />
      </Section>
      <FormDialog
        visible={editorOpen}
        title={t('mogoAgentApiKeyDialogTitle')}
        onClose={closeEditor}
      >
        <Field
          label={t('mogoAgentApiKey')}
          value={draft}
          onChangeText={updateDraft}
          placeholder={t('mogoAgentApiKeyPlaceholder')}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          editable={!saving}
          autoFocus
        />
        <Action
          title={t('cancel')}
          onPress={closeEditor}
          disabled={saving}
          variant="secondary"
        />
        <Action
          title={t('mogoAgentApiKeySave')}
          onPress={saveApiKey}
          disabled={saving || !draft.trim()}
          variant="primary"
        />
      </FormDialog>
    </Page>
  );
}
