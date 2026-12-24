import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  formatCloudServerEndpoint,
  validateCloudServerDraft,
} from '@mogo/core-shared';
import { API_KEY_MASK } from '@mogo/mogo-agent-core';
import { useAgentApiKeySettings } from '@mogo/mogo-agent-react';
import { usePreferences } from '../platform/PreferencesProvider';
import FormDialog from '../components/FormDialog';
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
  const { colors, theme, cloudServer, update, saveCloudServer } = usePreferences();
  const [cloudEditorOpen, setCloudEditorOpen] = useState(false);
  const [cloudIp, setCloudIp] = useState('');
  const [cloudPort, setCloudPort] = useState('');
  const [cloudErrorKey, setCloudErrorKey] = useState(null);
  const [cloudSaving, setCloudSaving] = useState(false);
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

  const openCloudEditor = () => {
    setCloudIp(cloudServer?.ip ?? '');
    setCloudPort(cloudServer?.port ? String(cloudServer.port) : '');
    setCloudErrorKey(null);
    setCloudEditorOpen(true);
  };

  const closeCloudEditor = () => {
    if (cloudSaving) return;
    setCloudEditorOpen(false);
    setCloudErrorKey(null);
  };

  const saveCloudServerForm = async () => {
    const result = validateCloudServerDraft({ ip: cloudIp, port: cloudPort });
    if (!result.valid) {
      setCloudErrorKey(result.errorKey);
      return;
    }
    setCloudSaving(true);
    setCloudErrorKey(null);
    try {
      await saveCloudServer(result.value);
      setCloudEditorOpen(false);
      Alert.alert(
        t(result.cleared ? 'cloudServerCleared' : 'cloudServerSaved'),
        '',
        [{ text: t('confirm') }],
        { cancelable: false },
      );
    } catch {
      Alert.alert(t('cloudServerSaveFailed'), '', [{ text: t('confirm') }], { cancelable: false });
    } finally {
      setCloudSaving(false);
    }
  };

  const clearCloudServer = async () => {
    setCloudSaving(true);
    setCloudErrorKey(null);
    try {
      await saveCloudServer(null);
      setCloudEditorOpen(false);
      Alert.alert(t('cloudServerCleared'), '', [{ text: t('confirm') }], { cancelable: false });
    } catch {
      Alert.alert(t('cloudServerSaveFailed'), '', [{ text: t('confirm') }], { cancelable: false });
    } finally {
      setCloudSaving(false);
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
        <LinkRow
          title={t('mogoAgentApiKey')}
          value={configured ? API_KEY_MASK : t('mogoAgentApiKeyNotConfigured')}
          disabled={loading}
          onPress={openEditor}
        />
        <LinkRow
          title={t('cloudServer')}
          value={
            cloudServer
              ? formatCloudServerEndpoint(cloudServer)
              : t('cloudServerNotConfigured')
          }
          onPress={openCloudEditor}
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
      <FormDialog
        visible={cloudEditorOpen}
        title={t('cloudServerDialogTitle')}
        onClose={closeCloudEditor}
      >
        <Field
          label={t('cloudServerIp')}
          value={cloudIp}
          onChangeText={value => {
            setCloudIp(value);
            setCloudErrorKey(null);
          }}
          placeholder={t('cloudServerIpPlaceholder')}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!cloudSaving}
          autoFocus
        />
        <Field
          label={t('cloudServerPort')}
          value={cloudPort}
          onChangeText={value => {
            setCloudPort(value);
            setCloudErrorKey(null);
          }}
          placeholder={t('cloudServerPortPlaceholder')}
          keyboardType="number-pad"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!cloudSaving}
        />
        {cloudErrorKey && (
          <Label
            accessibilityRole="alert"
            style={[styles.error, { color: colors.danger }]}
          >
            {t(cloudErrorKey)}
          </Label>
        )}
        {Boolean(cloudServer) && (
          <Action
            title={t('cloudServerClear')}
            onPress={clearCloudServer}
            disabled={cloudSaving}
            danger
          />
        )}
        <Action
          title={t('cancel')}
          onPress={closeCloudEditor}
          disabled={cloudSaving}
          variant="secondary"
        />
        <Action
          title={t('cloudServerSave')}
          onPress={saveCloudServerForm}
          disabled={
            cloudSaving || (!cloudServer && !cloudIp.trim() && !cloudPort.trim())
          }
          variant="primary"
        />
      </FormDialog>
    </Page>
  );
}

const styles = StyleSheet.create({
  error: { marginTop: 8, marginBottom: 8, fontSize: 13 },
});
