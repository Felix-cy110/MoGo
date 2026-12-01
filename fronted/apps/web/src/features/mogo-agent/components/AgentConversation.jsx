import React, { Fragment, useCallback, useLayoutEffect, useRef } from 'react';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { mogoAgentErrorKey } from '@mogo/mogo-agent-core';

export function AgentConversation({
  turns,
  loading,
  loadingOlder,
  hasOlder,
  loadFailed,
  onLoadOlder,
  onRetry,
}) {
  const { t } = useTranslation();
  const scrollRef = useRef(null);
  const loadingOlderRef = useRef(false);
  const followsLatestRef = useRef(true);
  const initializedRef = useRef(false);
  const previousLastTurnRef = useRef(null);
  const lastTurn = turns.at(-1);
  const lastTurnSignature = lastTurn
    ? `${lastTurn.id}:${lastTurn.status}:${lastTurn.output?.length || 0}`
    : null;

  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (!container || loading) return;
    const firstRender = !initializedRef.current;
    const latestChanged = previousLastTurnRef.current !== lastTurnSignature;
    if (firstRender || (latestChanged && followsLatestRef.current)) {
      container.scrollTop = container.scrollHeight;
    }
    initializedRef.current = true;
    previousLastTurnRef.current = lastTurnSignature;
  }, [lastTurnSignature, loading]);

  const loadOlder = useCallback(async () => {
    if (!hasOlder || loadingOlderRef.current || loadingOlder) return;
    const container = scrollRef.current;
    if (!container) return;
    const previousHeight = container.scrollHeight;
    const previousTop = container.scrollTop;
    loadingOlderRef.current = true;
    try {
      await onLoadOlder();
    } finally {
      requestAnimationFrame(() => {
        const current = scrollRef.current;
        if (current) current.scrollTop = previousTop + current.scrollHeight - previousHeight;
        loadingOlderRef.current = false;
      });
    }
  }, [hasOlder, loadingOlder, onLoadOlder]);

  const handleScroll = event => {
    const container = event.currentTarget;
    followsLatestRef.current =
      container.scrollHeight - container.scrollTop - container.clientHeight < 64;
    if (container.scrollTop <= 32) loadOlder();
  };

  return (
    <section
      ref={scrollRef}
      onScroll={handleScroll}
      onWheel={event => {
        if (event.deltaY < 0 && event.currentTarget.scrollTop <= 0) loadOlder();
      }}
      className={`min-h-0 flex-1 ${turns.length ? 'overflow-y-auto py-5' : 'flex items-center justify-center pb-16'}`}
    >
      {loading && !turns.length ? (
        <LoaderCircle className="animate-spin text-slate-400" size={20} aria-label={t('mogoAgentHistoryLoading')} />
      ) : loadFailed && !turns.length ? (
        <div className="flex flex-col items-center gap-3 px-5 text-center text-sm text-slate-500 dark:text-slate-400">
          <p>{t('mogoAgentHistoryLoadFailed')}</p>
          <button
            type="button"
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 transition hover:border-slate-400 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white"
            onClick={onRetry}
            aria-label={t('mogoAgentHistoryRetry')}
            title={t('mogoAgentHistoryRetry')}
          >
            <RefreshCw size={15} aria-hidden="true" />
          </button>
        </div>
      ) : turns.length ? (
        <div className="flex flex-col gap-3" aria-live="polite">
          {(loadingOlder || loadFailed) && (
            <div className="flex min-h-8 items-center justify-center">
              {loadingOlder ? (
                <LoaderCircle className="animate-spin text-slate-400" size={16} aria-label={t('mogoAgentHistoryLoadingOlder')} />
              ) : (
                <button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  onClick={onRetry}
                  aria-label={t('mogoAgentHistoryRetry')}
                  title={t('mogoAgentHistoryRetry')}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          {turns.map(turn => (
            <Fragment key={turn.id}>
              <p className="ml-auto max-w-[82%] whitespace-pre-wrap break-words rounded-lg bg-slate-100 px-3 py-2 text-sm leading-6 dark:bg-slate-800">
                {turn.input}
              </p>
              {(turn.status === 'complete' || (turn.status === 'pending' && turn.output)) && (
                <p className="mr-auto max-w-[82%] whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-6 dark:border-slate-800 dark:bg-slate-950">
                  {turn.output}
                </p>
              )}
              {turn.status === 'error' && (
                <p className="mr-auto max-w-[82%] whitespace-pre-wrap break-words rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm leading-6 text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300">
                  {t(turn.errorKey || mogoAgentErrorKey({ code: turn.errorCode }))}
                </p>
              )}
            </Fragment>
          ))}
        </div>
      ) : (
        <div className="max-w-sm text-center">
          <h2 className="text-3xl font-semibold">{t('mogoAgentWelcomeTitle')}</h2>
          <p className="mt-3 text-sm leading-6 text-slate-500 dark:text-slate-400">
            {t('mogoAgentWelcomeMessage')}
          </p>
        </div>
      )}
    </section>
  );
}
