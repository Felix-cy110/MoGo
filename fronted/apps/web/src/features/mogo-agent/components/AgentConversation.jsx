import React, { Fragment, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

export function AgentConversation({ turns }) {
  const { t } = useTranslation();
  const scrollRef = useRef(null);

  useEffect(() => {
    const container = scrollRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [turns]);

  return (
    <section
      ref={scrollRef}
      className={`min-h-0 flex-1 ${turns.length ? 'overflow-y-auto py-5' : 'flex items-center justify-center pb-16'}`}
    >
      {turns.length ? (
        <div className="flex flex-col gap-3" aria-live="polite">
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
