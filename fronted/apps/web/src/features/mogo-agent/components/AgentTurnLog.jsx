import React, { useEffect, useRef } from 'react';
import { LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function AgentTurnLog({ turns }) {
  const { t } = useTranslation();
  const scrollRef = useRef(null);

  const roleLabel = role => (
    role === 'assistant'
      ? t('mogoAgentLogRoleAssistant')
      : t('mogoAgentLogRoleUser')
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
          {t('mogoAgentLogCount', { count: turns.length })}
        </span>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
        {turns.length ? (
          turns.map((turn, index) => (
            <article key={turn.id} className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t('mogoAgentLogTurn', { number: index + 1 })}
              </h3>
              <dl className="mt-3 space-y-3">
                <div>
                  <dt className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    {t('mogoAgentLogInput')}
                  </dt>
                  <dd className="mt-2">
                    {Array.isArray(turn.providerInput) ? (
                      <ol className="space-y-3">
                        {turn.providerInput.map((message, messageIndex) => (
                          <li
                            key={`${turn.id}-${messageIndex}`}
                            className="border-l-2 border-slate-300 pl-3 dark:border-slate-700"
                          >
                            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                              <span>{messageIndex + 1}</span>
                              <span className="font-semibold uppercase">{roleLabel(message.role)}</span>
                            </div>
                            <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">{message.content}</pre>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {t(turn.status === 'error'
                          ? 'mogoAgentLogInputUnavailable'
                          : 'mogoAgentLogInputPending')}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    {t('mogoAgentLogOutput')}
                  </dt>
                  <dd className="mt-1">
                    {turn.status === 'pending' && (
                      <span className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <LoaderCircle className="animate-spin" size={14} aria-hidden="true" />
                        {t('mogoAgentLogPending')}
                      </span>
                    )}
                    {turn.status === 'error' && (
                      <span className="text-xs text-red-700 dark:text-red-300">
                        {t(turn.errorKey || 'mogoAgentLogFailed')}
                      </span>
                    )}
                    {turn.status === 'complete' && (
                      <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">{turn.output}</pre>
                    )}
                  </dd>
                </div>
              </dl>
            </article>
          ))
        ) : (
          <div className="flex h-full min-h-48 items-center justify-center px-5 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('mogoAgentLogEmpty')}
          </div>
        )}
      </div>
    </aside>
  );
}
