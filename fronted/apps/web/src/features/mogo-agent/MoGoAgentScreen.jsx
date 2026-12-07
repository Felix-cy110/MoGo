import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  createMoGoAgentApi,
  formatAgentLogDate,
  mogoAgentErrorKey,
  requireAgentApiKey,
} from '@mogo/mogo-agent-core';
import { useAgentTurnHistory } from '@mogo/mogo-agent-react';
import { AppControls } from '../../components/AppControls';
import { NoticeDialog } from '../../components/NoticeDialog';
import { AgentConversation } from './components/AgentConversation';
import { AgentInputDialog } from './components/AgentInputDialog';
import { AgentTurnLog } from './components/AgentTurnLog';

const mogoAgentClient = createMoGoAgentApi({ baseUrl: '/api' });

export function MoGoAgentScreen({ onBack, onOpenProfile, onOpenSettings, client = mogoAgentClient }) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState('');
  const {
    turns,
    loading: turnHistoryLoading,
    loadingOlder: turnHistoryLoadingOlder,
    loadFailed: turnHistoryLoadFailed,
    hasOlder: hasOlderTurns,
    appendTurn,
    updateTurn,
    removeTurn,
    loadOlder: loadOlderTurns,
    refreshLatest: refreshLatestTurns,
    retry: retryTurnHistory,
  } = useAgentTurnHistory({ api: client });
  const [logDate, setLogDate] = useState(() => formatAgentLogDate());
  const [persistedLogTurns, setPersistedLogTurns] = useState([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsLoadFailed, setLogsLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const sendingRef = useRef(false);
  const [clearingContext, setClearingContext] = useState(false);
  const [noticeKey, setNoticeKey] = useState(null);
  const [pendingInput, setPendingInput] = useState(null);
  const [submittingInput, setSubmittingInput] = useState(false);
  const selectedLogDateRef = useRef(logDate);
  const language = i18n.resolvedLanguage || i18n.language;
  const canSend = draft.trim().length > 0 && !busy && !pendingInput && !clearingContext && !turnHistoryLoading;

  useEffect(() => {
    document.title = `${t('mogoAgentTitle')} · ${t('toolboxName')}`;
  }, [language, t]);

  useEffect(() => {
    selectedLogDateRef.current = logDate;
  }, [logDate]);

  const loadTurnLogs = useCallback(async (date, { syncTurnId = null, background = false } = {}) => {
    if (!background && selectedLogDateRef.current === date) {
      setLogsLoading(true);
      setLogsLoadFailed(false);
    }
    try {
      const logs = await client.getTurnLogs(date);
      if (!Array.isArray(logs)) throw new Error('Invalid Agent turn log response');
      if (selectedLogDateRef.current === date) {
        setPersistedLogTurns(logs);
        setLogsLoadFailed(false);
      }
      if (syncTurnId) {
        updateTurn(syncTurnId, { logSynced: true });
      }
      return true;
    } catch {
      if (!background && selectedLogDateRef.current === date) setLogsLoadFailed(true);
      return false;
    } finally {
      if (!background && selectedLogDateRef.current === date) setLogsLoading(false);
    }
  }, [client, updateTurn]);

  const syncCompletedTurn = useCallback(async (turnId, turnDate) => {
    const synced = await loadTurnLogs(turnDate, { syncTurnId: turnId, background: true });
    if (synced) await refreshLatestTurns();
  }, [loadTurnLogs, refreshLatestTurns]);

  useEffect(() => {
    loadTurnLogs(logDate);
  }, [loadTurnLogs, logDate]);

  const changeLogDate = date => {
    selectedLogDateRef.current = date;
    setPersistedLogTurns([]);
    setLogsLoadFailed(false);
    setLogsLoading(true);
    setLogDate(date);
  };

  const clearContext = async () => {
    if (clearingContext || sendingRef.current) return;
    setClearingContext(true);
    try {
      await client.clearContext();
      if (pendingInput) removeTurn(pendingInput.turnId);
      setPendingInput(null);
      setNoticeKey('mogoAgentContextCleared');
    } catch {
      setNoticeKey('mogoAgentClearContextFailed');
    } finally {
      setClearingContext(false);
    }
  };

  const send = async event => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || sendingRef.current || clearingContext || turnHistoryLoading) return;
    sendingRef.current = true;
    setBusy(true);
    let turnId;
    let turnDate;
    try {
      await requireAgentApiKey(client);
      turnId = crypto.randomUUID();
      turnDate = formatAgentLogDate();
      appendTurn({
        id: turnId,
        input: content,
        providerTurns: null,
        output: '',
        status: 'pending',
        logDate: turnDate,
        logSynced: false,
      });
      setDraft(current => current === draft ? '' : current);
      const response = await client.createResponseStream({
        input: content,
        onDelta: delta => updateTurn(turnId, turn => ({
          output: `${turn.output || ''}${delta}`,
        })),
      });
      if (response.status === 'requires_input' && response.inputRequest) {
        updateTurn(turnId, {
          providerTurns: response.providerTurns,
          status: 'pending',
        });
        setPendingInput({ turnId, turnDate, request: response.inputRequest });
      } else {
        updateTurn(turnId, {
          providerTurns: response.providerTurns,
          responseId: response.id,
          output: response.text,
          status: 'complete',
        });
        void syncCompletedTurn(turnId, turnDate);
      }
    } catch (error) {
      const errorKey = mogoAgentErrorKey(error);
      if (turnId) {
        if (error?.code === 'MOGO_AGENT_API_KEY_REQUIRED') {
          removeTurn(turnId);
          setDraft(current => current || draft);
        } else {
          updateTurn(turnId, { errorKey, status: 'error' });
          void syncCompletedTurn(turnId, turnDate);
        }
      }
      setNoticeKey(errorKey);
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  };

  const submitRequestedInput = async answer => {
    if (!pendingInput || submittingInput) return;
    setSubmittingInput(true);
    const { turnId, turnDate } = pendingInput;
    try {
      const response = await client.submitInputStream({
        answer,
        onDelta: delta => updateTurn(turnId, turn => ({
          output: `${turn.output || ''}${delta}`,
        })),
      });
      updateTurn(turnId, { providerTurns: response.providerTurns });
      if (response.status === 'requires_input' && response.inputRequest) {
        setPendingInput({ turnId, turnDate, request: response.inputRequest });
      } else {
        updateTurn(turnId, {
          responseId: response.id,
          output: response.text,
          status: 'complete',
        });
        setPendingInput(null);
        void syncCompletedTurn(turnId, turnDate);
      }
    } catch (error) {
      setNoticeKey(mogoAgentErrorKey(error));
    } finally {
      setSubmittingInput(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col bg-white text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100 md:h-screen md:overflow-hidden">
      <header className="shrink-0 border-b border-slate-200 dark:border-slate-800">
        <div className="flex w-full items-center justify-between gap-3 px-5 py-2">
          <div className="flex min-w-0 items-center gap-3">
            <button className="back-button" type="button" onClick={onBack} aria-label={t('mogoAgentBack')} title={t('mogoAgentBack')}>
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <h1 className="truncate text-lg font-semibold">{t('mogoAgentTitle')}</h1>
          </div>
          <AppControls onOpenProfile={onOpenProfile} onOpenSettings={onOpenSettings} />
        </div>
      </header>

      <div className="grid min-h-0 flex-1 md:grid-cols-2">
        <section className="flex min-h-[calc(100vh-49px)] min-w-0 flex-col md:min-h-0">
          <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col px-5">
            <AgentConversation
              turns={turns}
              loading={turnHistoryLoading}
              loadingOlder={turnHistoryLoadingOlder}
              hasOlder={hasOlderTurns}
              loadFailed={turnHistoryLoadFailed}
              onLoadOlder={loadOlderTurns}
              onRetry={retryTurnHistory}
            />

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
                >
                  <ArrowUp size={17} aria-hidden="true" />
                </button>
              </div>
            </form>
          </div>
        </section>
        <AgentTurnLog
          turns={[
            ...persistedLogTurns,
            ...turns.filter(turn => turn.logDate === logDate && !turn.logSynced),
          ]}
          date={logDate}
          onDateChange={changeLogDate}
          loading={logsLoading}
          loadFailed={logsLoadFailed}
          onRetry={() => loadTurnLogs(logDate)}
          onClearContext={clearContext}
          clearingContext={clearingContext}
        />
      </div>
      <AgentInputDialog
        request={pendingInput?.request || null}
        submitting={submittingInput}
        onSubmit={submitRequestedInput}
      />
      <NoticeDialog
        title={noticeKey ? t(noticeKey) : null}
        confirmLabel={t('confirm')}
        onDismiss={() => setNoticeKey(null)}
        titleId="mogo-agent-notice-title"
      />
    </main>
  );
}
