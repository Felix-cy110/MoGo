import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatJsonForDisplay } from '@mogo/mogo-agent-core';

function ProviderTurnLog({ title, requestJson, responseJson, requestLabel, responseLabel }) {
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
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">{formatJsonForDisplay(requestJson)}</pre>
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                {responseLabel}
              </dt>
              <dd className="mt-1 overflow-x-auto">
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">{formatJsonForDisplay(responseJson)}</pre>
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </article>
  );
}

export function AgentTurnLog({ turns }) {
  const { t } = useTranslation();
  const scrollRef = useRef(null);
  const providerTurnCount = turns.reduce(
    (count, turn) => count + (Array.isArray(turn.providerTurns) ? turn.providerTurns.length : 0),
    0,
  );

  useEffect(() => {
    const container = scrollRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [turns]);

  return (
    <aside className="flex min-h-[50vh] min-w-0 flex-col border-t border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/30 md:min-h-0 md:border-l md:border-t-0">
      <div className="flex min-h-12 shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-5 dark:border-slate-800">
        <h2 className="text-sm font-semibold">{t('mogoAgentLogTitle')}</h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {t('mogoAgentLogCount', { count: providerTurnCount })}
        </span>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
        {turns.length ? (
          turns.flatMap((turn, requestIndex) => {
            const providerTurns = Array.isArray(turn.providerTurns) ? turn.providerTurns : [];
            if (providerTurns.length) {
              return providerTurns.map((providerTurn, providerTurnIndex) => (
                <ProviderTurnLog
                  key={`${turn.id}-${providerTurnIndex}`}
                  title={t('mogoAgentLogTurn', {
                    requestNumber: requestIndex + 1,
                    turnNumber: providerTurnIndex + 1,
                  })}
                  requestJson={providerTurn.requestJson}
                  responseJson={providerTurn.responseJson}
                  requestLabel={t('mogoAgentLogRequest')}
                  responseLabel={t('mogoAgentLogResponse')}
                />
              ));
            }

            return [
              <article key={turn.id} className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t('mogoAgentLogTurn', {
                    requestNumber: requestIndex + 1,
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
                        {t(turn.errorKey || 'mogoAgentLogFailed')}
                      </p>
                    </div>
                  )}
                </div>
              </article>,
            ];
          })
        ) : (
          <div className="flex h-full min-h-48 items-center justify-center px-5 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('mogoAgentLogEmpty')}
          </div>
        )}
      </div>
    </aside>
  );
}
