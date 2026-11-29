import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { createMoGoAgentApi } from '@mogo/mogo-agent-core';
import { FormFieldRow } from '../../components/FormFieldRow';
import { AppControls } from '../../components/AppControls';
import { NoticeDialog } from '../../components/NoticeDialog';
import { LanguageSwitcher } from '../personal-finance/components/LanguageSwitcher';
import { ThemeSwitcher } from '../personal-finance/components/ThemeSwitcher';

const mogoAgentClient = createMoGoAgentApi({ baseUrl: '/api' });

export function SettingsScreen({ onBack, isDark, onToggleTheme, onOpenDataManagement, onOpenProfile, agentClient = mogoAgentClient }) {
  const { t, i18n } = useTranslation();
  const [apiKey, setApiKey] = useState('');
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(true);
  const [noticeKey, setNoticeKey] = useState(null);
  const language = i18n.resolvedLanguage || i18n.language;

  useEffect(() => {
    document.title = `${t('settings')} · ${t('toolboxName')}`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('settingsDescription'));
  }, [language, t]);

  useEffect(() => {
    let active = true;
    setSettingsBusy(true);
    agentClient.getSettings()
      .then(settings => {
        if (active) setApiKeyConfigured(Boolean(settings.apiKeyConfigured));
      })
      .catch(() => {
        if (active) setNoticeKey('mogoAgentSettingsLoadFailed');
      })
      .finally(() => {
        if (active) setSettingsBusy(false);
      });
    return () => { active = false; };
  }, [agentClient]);

  const saveApiKey = async () => {
    setSettingsBusy(true);
    try {
      const settings = await agentClient.saveSettings(apiKey);
      setApiKey('');
      setApiKeyConfigured(Boolean(settings.apiKeyConfigured));
      setNoticeKey('mogoAgentApiKeySaved');
    } catch {
      setNoticeKey('mogoAgentSettingsSaveFailed');
    } finally {
      setSettingsBusy(false);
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
          <FormFieldRow label={t('mogoAgentApiKey')} htmlFor="mogo-agent-api-key" alignStart>
            <div>
              <input
                id="mogo-agent-api-key"
                className="form-row-field"
                type="password"
                autoComplete="off"
                spellCheck="false"
                placeholder={t(apiKeyConfigured ? 'mogoAgentApiKeyReplacePlaceholder' : 'mogoAgentApiKeyPlaceholder')}
                value={apiKey}
                onChange={event => setApiKey(event.target.value)}
                disabled={settingsBusy}
              />
              {apiKeyConfigured && <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">{t('mogoAgentApiKeyConfigured')}</p>}
              <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('mogoAgentApiKeyHint')}</p>
              <button className="button-primary mt-3 w-full" type="button" disabled={settingsBusy || !apiKey.trim()} onClick={saveApiKey}>{t('mogoAgentApiKeySave')}</button>
            </div>
          </FormFieldRow>
          <button className="settings-link-row" type="button" onClick={onOpenDataManagement}>
            <span>{t('dataManagement')}</span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <NoticeDialog
        title={noticeKey ? t(noticeKey) : null}
        confirmLabel={t('confirm')}
        onDismiss={() => setNoticeKey(null)}
        titleId="mogo-agent-settings-notice-title"
      />
    </main>
  );
}
