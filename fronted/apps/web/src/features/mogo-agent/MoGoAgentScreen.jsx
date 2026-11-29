import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUp, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  createDeepSeekResponsesClient,
  mogoAgentErrorKey,
} from '@mogo/mogo-agent-runtime';
import { AppControls } from '../../components/AppControls';
import { NoticeDialog } from '../../components/NoticeDialog';

const mogoAgentClient = createDeepSeekResponsesClient();

export function MoGoAgentScreen({ apiKey, onBack, onOpenProfile, onOpenSettings, client = mogoAgentClient }) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [noticeKey, setNoticeKey] = useState(null);
  const language = i18n.resolvedLanguage || i18n.language;
  const canSend = draft.trim().length > 0 && !busy;

  useEffect(() => {
    document.title = `${t('mogoAgentTitle')} · ${t('toolboxName')}`;
  }, [language, t]);

  const send = async event => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || busy) return;
    if (!apiKey?.trim()) {
      setNoticeKey('mogoAgentApiKeyRequired');
      return;
    }
    const userMessage = { id: crypto.randomUUID(), role: 'user', content };
    setMessages(current => [...current, userMessage]);
    setDraft('');
    setBusy(true);
    try {
      const response = await client.createResponse({ apiKey, input: content });
      setMessages(current => [
        ...current,
        { id: response.id || crypto.randomUUID(), role: 'assistant', content: response.text },
      ]);
    } catch (error) {
      setNoticeKey(mogoAgentErrorKey(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col bg-white text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="shrink-0 border-b border-slate-200 dark:border-slate-800">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-5 py-2">
          <div className="flex min-w-0 items-center gap-3">
            <button className="back-button" type="button" onClick={onBack} aria-label={t('mogoAgentBack')} title={t('mogoAgentBack')}>
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <h1 className="truncate text-lg font-semibold">{t('mogoAgentTitle')}</h1>
          </div>
          <AppControls onOpenProfile={onOpenProfile} onOpenSettings={onOpenSettings} />
        </div>
      </header>

      <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col px-5">
        <section className={`min-h-0 flex-1 ${messages.length ? 'overflow-y-auto py-5' : 'flex items-center justify-center pb-16'}`}>
          {messages.length ? (
            <div className="flex flex-col gap-3" aria-live="polite">
              {messages.map(message => (
                <p key={message.id} className={`max-w-[82%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm leading-6 ${message.role === 'user' ? 'ml-auto bg-slate-100 dark:bg-slate-800' : 'mr-auto border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'}`}>
                  {message.content}
                </p>
              ))}
            </div>
          ) : (
            <div className="max-w-sm text-center">
              <h2 className="text-3xl font-semibold">{t('mogoAgentWelcomeTitle')}</h2>
              <p className="mt-3 text-sm leading-6 text-slate-500 dark:text-slate-400">{t('mogoAgentWelcomeMessage')}</p>
            </div>
          )}
        </section>

        <form className="shrink-0 pb-5" onSubmit={send}>
          <div className="relative">
            <input
              type="text"
              className="w-full rounded-lg border border-slate-300 bg-white py-3 pl-4 pr-12 text-sm text-slate-900 outline-none transition focus:border-slate-500 focus:ring-1 focus:ring-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-400"
              aria-label={t('mogoAgentInputPlaceholder')}
              placeholder={t('mogoAgentInputPlaceholder')}
              value={draft}
              onChange={event => setDraft(event.target.value)}
            />
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900 text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-35 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
              aria-label={t('mogoAgentSend')}
              title={t('mogoAgentSend')}
              disabled={!canSend}
              aria-busy={busy}
            >
              {busy ? <LoaderCircle className="animate-spin" size={17} aria-hidden="true" /> : <ArrowUp size={17} aria-hidden="true" />}
            </button>
          </div>
        </form>
      </div>
      <NoticeDialog
        title={noticeKey ? t(noticeKey) : null}
        confirmLabel={t('confirm')}
        onDismiss={() => setNoticeKey(null)}
        titleId="mogo-agent-notice-title"
      />
    </main>
  );
}
