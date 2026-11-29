import React, { useEffect } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FormFieldRow } from '../../components/FormFieldRow';
import { AppControls } from '../../components/AppControls';
import { LanguageSwitcher } from '../personal-finance/components/LanguageSwitcher';
import { ThemeSwitcher } from '../personal-finance/components/ThemeSwitcher';

export function SettingsScreen({ apiKey, onApiKeyChange, onBack, isDark, onToggleTheme, onOpenDataManagement, onOpenProfile }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage || i18n.language;

  useEffect(() => {
    document.title = `${t('settings')} · ${t('toolboxName')}`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('settingsDescription'));
  }, [language, t]);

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
                placeholder={t('mogoAgentApiKeyPlaceholder')}
                value={apiKey}
                onChange={event => onApiKeyChange(event.target.value)}
              />
              <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('mogoAgentApiKeyHint')}</p>
            </div>
          </FormFieldRow>
          <button className="settings-link-row" type="button" onClick={onOpenDataManagement}>
            <span>{t('dataManagement')}</span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </main>
  );
}
