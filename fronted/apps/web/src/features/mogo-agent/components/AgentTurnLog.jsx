import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Eraser, LoaderCircle, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  formatPerformanceJsonForDisplay,
  mogoAgentErrorKey,
} from '@mogo/mogo-agent-core';
import { selectVisibleAgentLogTurns } from '@mogo/mogo-agent-react';
import { ProviderJson } from './ProviderJson';

function ProviderTurnLog({
  title,
  requestJson,
  responseJson,
  performance,
  showPerformance,
  requestLabel,
  responseLabel,
  performanceLabel,
  expandInstructionsLabel,
  collapseInstructionsLabel,
  expandToolsLabel,
  collapseToolsLabel,
}) {
  const [isExpanded, setIsExpanded] = useState(true);
  const contentId = useId();

  return (
    <article className="border-b border-slate-200 dark:border-slate-800">
      <h3>
        <button
          type="button"
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400 dark:hover:bg-slate-800/60 dark:focus-visible:ring-slate-500"
          aria-expanded={isExpanded}
          aria-controls={contentId}
          onClick={() => setIsExpanded((expanded) => !expanded)}
        >
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{title}</span>
          <ChevronDown
            className={`shrink-0 text-slate-400 transition-transform duration-200 motion-reduce:transition-none dark:text-slate-500 ${isExpanded ? 'rotate-180' : ''}`}
            size={15}
            aria-hidden="true"
          />
        </button>
      </h3>
      <div
        id={contentId}
        aria-hidden={!isExpanded}
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
      >
        <div className="min-h-0 overflow-hidden">
          <dl className="space-y-4 px-5 pb-4">
            <div>
              <dt className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                {requestLabel}
              </dt>
              <dd className="mt-1 overflow-x-auto">
                <ProviderJson
                  rawJson={requestJson}
                  expandInstructionsLabel={expandInstructionsLabel}
                  collapseInstructionsLabel={collapseInstructionsLabel}
                  expandToolsLabel={expandToolsLabel}
                  collapseToolsLabel={collapseToolsLabel}
                />
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                {responseLabel}
              </dt>
              <dd className="mt-1 overflow-x-auto">
                <ProviderJson
                  rawJson={responseJson}
                  expandInstructionsLabel={expandInstructionsLabel}
                  collapseInstructionsLabel={collapseInstructionsLabel}
                  expandToolsLabel={expandToolsLabel}
                  collapseToolsLabel={collapseToolsLabel}
                />
              </dd>
            </div>
            {showPerformance && performance && (
              <div>
                <dt className="text-[11px] font-semibold uppercase text-red-700 dark:text-red-300">
                  {performanceLabel}
                </dt>
                <dd className="mt-1 overflow-x-auto">
                  <pre className="whitespace-pre-wrap break-words font-mono text-xs font-semibold leading-5 text-red-700 dark:text-red-300">{formatPerformanceJsonForDisplay(performance)}</pre>
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>
    </article>
  );
}

export function AgentTurnLog({
  turns,
  date,
  onDateChange,
  loading,
  loadFailed,
  onRetry,
  onClearContext,
  clearingContext,
}) {
  const { t } = useTranslation();
  const scrollRef = useRef(null);
  const [hideErrorTurns, setHideErrorTurns] = useState(false);
  const [showPerformance, setShowPerformance] = useState(false);
  const visibleTurns = selectVisibleAgentLogTurns(turns, hideErrorTurns);

  useEffect(() => {
    const container = scrollRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [hideErrorTurns, showPerformance, turns]);

  return (
    <aside className="flex min-h-[50vh] min-w-0 flex-col border-t border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/30 md:min-h-0 md:border-l md:border-t-0">
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 px-5 py-2 dark:border-slate-800">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <h2 className="shrink-0 text-sm font-semibold">{t('mogoAgentLogTitle')}</h2>
          <label className="min-w-0">
            <span className="sr-only">{t('mogoAgentLogDate')}</span>
            <input
              type="date"
              value={date}
              onChange={event => {
                if (event.target.value) onDateChange(event.target.value);
              }}
              aria-label={t('mogoAgentLogDate')}
              className="min-w-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:border-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:focus:border-slate-400"
            />
          </label>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <button
            type="button"
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded border border-slate-300 bg-white px-2 text-xs text-slate-700 transition hover:border-slate-400 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white"
            onClick={onClearContext}
            disabled={clearingContext}
          >
            {clearingContext ? (
              <LoaderCircle className="animate-spin" size={13} aria-hidden="true" />
            ) : (
              <Eraser size={13} aria-hidden="true" />
            )}
            <span>{t('mogoAgentClearContext')}</span>
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={hideErrorTurns}
              onChange={event => setHideErrorTurns(event.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer accent-slate-700 dark:accent-slate-300"
            />
            <span>{t('mogoAgentLogHideErrors')}</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showPerformance}
              onChange={event => setShowPerformance(event.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer accent-slate-700 dark:accent-slate-300"
            />
            <span>{t('mogoAgentLogShowPerformance')}</span>
          </label>
          <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
            {t('mogoAgentLogCount', { count: visibleTurns.length })}
          </span>
        </div>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
        {loading ? (
          <div className="flex h-full min-h-48 items-center justify-center text-slate-500 dark:text-slate-400">
            <LoaderCircle className="animate-spin" size={18} aria-hidden="true" />
          </div>
        ) : loadFailed ? (
          <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 px-5 text-center text-sm text-slate-500 dark:text-slate-400">
            <p>{t('mogoAgentLogLoadFailed')}</p>
            <button
              type="button"
              className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 transition hover:border-slate-400 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white"
              onClick={onRetry}
              aria-label={t('mogoAgentLogRetry')}
              title={t('mogoAgentLogRetry')}
            >
              <RefreshCw size={15} aria-hidden="true" />
            </button>
          </div>
        ) : visibleTurns.length ? (
          visibleTurns.flatMap(({ turn, requestNumber }) => {
            const providerTurns = Array.isArray(turn.providerTurns) ? turn.providerTurns : [];
            if (providerTurns.length) {
              return providerTurns.map((providerTurn, providerTurnIndex) => (
                <ProviderTurnLog
                  key={`${turn.id}-${providerTurnIndex}`}
                  title={t('mogoAgentLogTurn', {
                    requestNumber,
                    turnNumber: providerTurnIndex + 1,
                  })}
                  requestJson={providerTurn.requestJson}
                  responseJson={providerTurn.responseJson}
                  performance={providerTurn.performance}
                  showPerformance={showPerformance}
                  requestLabel={t('mogoAgentLogRequest')}
                  responseLabel={t('mogoAgentLogResponse')}
                  performanceLabel={t('mogoAgentLogPerformance')}
                  expandInstructionsLabel={t('mogoAgentLogExpandInstructions')}
                  collapseInstructionsLabel={t('mogoAgentLogCollapseInstructions')}
                  expandToolsLabel={t('mogoAgentLogExpandTools')}
                  collapseToolsLabel={t('mogoAgentLogCollapseTools')}
                />
              ));
            }

            return [
              <article key={turn.id} className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t('mogoAgentLogTurn', {
                    requestNumber,
                    turnNumber: 1,
                  })}
                </h3>
                <div className="mt-3">
                  {turn.status === 'pending' && (
                    <span className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <LoaderCircle className="animate-spin" size={14} aria-hidden="true" />
                      {t('mogoAgentLogInputPending')}
                    </span>
                  )}
                  {turn.status === 'error' && (
                    <div className="space-y-1 text-xs">
                      <p className="text-slate-500 dark:text-slate-400">
                        {t('mogoAgentLogInputUnavailable')}
                      </p>
                      <p className="text-red-700 dark:text-red-300">
                        {t(turn.errorKey || mogoAgentErrorKey({ code: turn.errorCode }))}
                      </p>
                    </div>
                  )}
                </div>
              </article>,
            ];
          })
        ) : (
          <div className="flex h-full min-h-48 items-center justify-center px-5 text-center text-sm text-slate-500 dark:text-slate-400">
            {t(hideErrorTurns && turns.length ? 'mogoAgentLogFilteredEmpty' : 'mogoAgentLogEmpty')}
          </div>
        )}
      </div>
    </aside>
  );
}
