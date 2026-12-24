import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CLOUD_SERVER_STORAGE_KEY,
  formatCloudServerEndpoint,
  parseStoredCloudServer,
  validateCloudServerDraft,
} from '@mogo/core-shared';
import { API_KEY_MASK, createMoGoAgentApi } from '@mogo/mogo-agent-core';
import { useAgentApiKeySettings } from '@mogo/mogo-agent-react';
import { AppControls } from '../../components/AppControls';
import { FormDialog } from '../../components/FormDialog';
import { FormFieldRow } from '../../components/FormFieldRow';
import { NoticeDialog } from '../../components/NoticeDialog';
import { LanguageSwitcher } from '../personal-finance/components/LanguageSwitcher';
import { ThemeSwitcher } from '../personal-finance/components/ThemeSwitcher';

const mogoAgentClient = createMoGoAgentApi({ baseUrl: '/api' });

export function SettingsScreen({ onBack, isDark, onToggleTheme, onOpenDataManagement, onOpenProfile, agentClient = mogoAgentClient }) {
  const { t, i18n } = useTranslation();
  const [noticeKey, setNoticeKey] = useState(null);
  const [cloudServer, setCloudServer] = useState(() =>
    parseStoredCloudServer(globalThis.localStorage?.getItem(CLOUD_SERVER_STORAGE_KEY)),
  );
  const [cloudEditorOpen, setCloudEditorOpen] = useState(false);
  const [cloudIp, setCloudIp] = useState('');
  const [cloudPort, setCloudPort] = useState('');
  const [cloudErrorKey, setCloudErrorKey] = useState(null);
  const [cloudSaving, setCloudSaving] = useState(false);
  const apiKeySettings = useAgentApiKeySettings({ api: agentClient });
  const language = i18n.resolvedLanguage || i18n.language;

  useEffect(() => {
    document.title = `${t('settings')} · ${t('toolboxName')}`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('settingsDescription'));
  }, [language, t]);

  useEffect(() => {
    if (apiKeySettings.loadFailed) setNoticeKey('mogoAgentSettingsLoadFailed');
  }, [apiKeySettings.loadFailed]);

  const saveApiKey = async event => {
    event.preventDefault();
    if (await apiKeySettings.save()) setNoticeKey('mogoAgentApiKeySaved');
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

  const saveCloudServerForm = event => {
    event.preventDefault();
    const result = validateCloudServerDraft({ ip: cloudIp, port: cloudPort });
    if (!result.valid) {
      setCloudErrorKey(result.errorKey);
      return;
    }
    setCloudSaving(true);
    setCloudErrorKey(null);
    try {
      if (result.cleared) {
        globalThis.localStorage?.removeItem(CLOUD_SERVER_STORAGE_KEY);
        setCloudServer(null);
        setNoticeKey('cloudServerCleared');
      } else {
        globalThis.localStorage?.setItem(
          CLOUD_SERVER_STORAGE_KEY,
          JSON.stringify(result.value),
        );
        setCloudServer(result.value);
        setNoticeKey('cloudServerSaved');
      }
      setCloudEditorOpen(false);
    } catch {
      setCloudErrorKey('cloudServerSaveFailed');
    } finally {
      setCloudSaving(false);
    }
  };

  const clearCloudServer = () => {
    setCloudSaving(true);
    setCloudErrorKey(null);
    try {
      globalThis.localStorage?.removeItem(CLOUD_SERVER_STORAGE_KEY);
      setCloudServer(null);
      setCloudEditorOpen(false);
      setNoticeKey('cloudServerCleared');
    } catch {
      setCloudErrorKey('cloudServerSaveFailed');
    } finally {
      setCloudSaving(false);
    }
  };

  return (
    <main className="min-h-screen bg-white text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-5 py-2">
          <div className="flex min-w-0 items-center gap-3">
            <button className="back-button" type="button" onClick={onBack} aria-label={t('settingsBack')} title={t('settingsBack')}>
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <h1 className="text-lg font-semibold">{t('settings')}</h1>
          </div>
          <AppControls onOpenProfile={onOpenProfile} />
        </div>
      </header>

      <div className="mx-auto max-w-xl px-5 py-6">
        <p className="section-label mb-4">{t('settingsDescription')}</p>
        <div className="form-sheet">
          <FormFieldRow label={t('language')} htmlFor="settings-language">
            <div id="settings-language" className="flex justify-end">
              <LanguageSwitcher t={t} language={language} onToggle={i18n.changeLanguage} />
            </div>
          </FormFieldRow>
          <FormFieldRow label={t('appearance')} htmlFor="settings-theme">
            <div id="settings-theme" className="flex justify-end">
              <ThemeSwitcher t={t} isDark={isDark} onToggle={onToggleTheme} />
            </div>
          </FormFieldRow>
          <button
            className="settings-link-row"
            type="button"
            onClick={apiKeySettings.openEditor}
            disabled={apiKeySettings.loading}
          >
            <span>{t('mogoAgentApiKey')}</span>
            <span className="flex min-w-0 items-center gap-2 text-slate-500 dark:text-slate-400">
              <span className="truncate text-xs">
                {apiKeySettings.configured ? API_KEY_MASK : t('mogoAgentApiKeyNotConfigured')}
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </span>
          </button>
          <button
            className="settings-link-row"
            type="button"
            onClick={openCloudEditor}
          >
            <span>{t('cloudServer')}</span>
            <span className="flex min-w-0 items-center gap-2 text-slate-500 dark:text-slate-400">
              <span className="truncate text-xs">
                {cloudServer ? formatCloudServerEndpoint(cloudServer) : t('cloudServerNotConfigured')}
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </span>
          </button>
          <button className="settings-link-row" type="button" onClick={onOpenDataManagement}>
            <span>{t('dataManagement')}</span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <FormDialog
        open={apiKeySettings.editorOpen}
        title={t('mogoAgentApiKeyDialogTitle')}
        onClose={apiKeySettings.closeEditor}
        busy={apiKeySettings.saving}
      >
        <form onSubmit={saveApiKey}>
          <label className="form-label mb-2" htmlFor="mogo-agent-api-key">
            {t('mogoAgentApiKey')}
          </label>
          <input
            id="mogo-agent-api-key"
            className="field"
            type="password"
            autoComplete="new-password"
            spellCheck="false"
            autoFocus
            placeholder={t('mogoAgentApiKeyPlaceholder')}
            value={apiKeySettings.draft}
            onChange={event => apiKeySettings.updateDraft(event.target.value)}
            disabled={apiKeySettings.saving}
          />
          {apiKeySettings.saveFailed && (
            <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">
              {t('mogoAgentSettingsSaveFailed')}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button className="button-secondary" type="button" disabled={apiKeySettings.saving} onClick={apiKeySettings.closeEditor}>
              {t('cancel')}
            </button>
            <button className="button-primary" type="submit" disabled={apiKeySettings.saving || !apiKeySettings.draft.trim()}>
              {t('mogoAgentApiKeySave')}
            </button>
          </div>
        </form>
      </FormDialog>
      <FormDialog
        open={cloudEditorOpen}
        title={t('cloudServerDialogTitle')}
        onClose={closeCloudEditor}
        busy={cloudSaving}
      >
        <form onSubmit={saveCloudServerForm}>
          <label className="form-label mb-2" htmlFor="cloud-server-ip">
            {t('cloudServerIp')}
          </label>
          <input
            id="cloud-server-ip"
            className="field"
            type="text"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            placeholder={t('cloudServerIpPlaceholder')}
            value={cloudIp}
            onChange={event => {
              setCloudIp(event.target.value);
              setCloudErrorKey(null);
            }}
            disabled={cloudSaving}
          />
          <label className="form-label mb-2 mt-4" htmlFor="cloud-server-port">
            {t('cloudServerPort')}
          </label>
          <input
            id="cloud-server-port"
            className="field"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder={t('cloudServerPortPlaceholder')}
            value={cloudPort}
            onChange={event => {
              setCloudPort(event.target.value);
              setCloudErrorKey(null);
            }}
            disabled={cloudSaving}
          />
          {cloudErrorKey && (
            <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">
              {t(cloudErrorKey)}
            </p>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            {cloudServer && (
              <button
                className="button-secondary text-red-700 dark:text-red-300"
                type="button"
                disabled={cloudSaving}
                onClick={clearCloudServer}
              >
                {t('cloudServerClear')}
              </button>
            )}
            <button className="button-secondary" type="button" disabled={cloudSaving} onClick={closeCloudEditor}>
              {t('cancel')}
            </button>
            <button
              className="button-primary"
              type="submit"
              disabled={cloudSaving || (!cloudServer && !cloudIp.trim() && !cloudPort.trim())}
            >
              {t('cloudServerSave')}
            </button>
          </div>
        </form>
      </FormDialog>
      <NoticeDialog
        title={noticeKey ? t(noticeKey) : null}
        confirmLabel={t('confirm')}
        onDismiss={() => {
          if (noticeKey === 'mogoAgentSettingsLoadFailed') apiKeySettings.dismissLoadError();
          setNoticeKey(null);
        }}
        titleId="mogo-agent-settings-notice-title"
      />
    </main>
  );
}
