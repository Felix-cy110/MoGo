import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export function AgentInputDialog({ request, submitting, onSubmit }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const [selectedOptionId, setSelectedOptionId] = useState('');
  const [customInput, setCustomInput] = useState('');

  useEffect(() => {
    setSelectedOptionId('');
    setCustomInput('');
  }, [request?.id]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (request && !dialog.open) dialog.showModal();
    if (!request && dialog.open) dialog.close();
  }, [request]);

  if (!request) return null;
  const customValue = customInput.trim();
  const canSubmit = !submitting && Boolean(selectedOptionId || customValue);

  const submit = event => {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit({
      requestId: request.id,
      selectedOptionId: selectedOptionId || null,
      customInput: selectedOptionId ? null : customValue,
    });
  };

  return (
    <dialog
      ref={dialogRef}
      className="m-auto w-[calc(100%_-_2.5rem)] max-w-md border border-slate-300 bg-white p-5 text-slate-900 shadow-lg backdrop:bg-black/35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      aria-labelledby="mogo-agent-input-title"
      onCancel={event => event.preventDefault()}
    >
      <form onSubmit={submit}>
        <h2 id="mogo-agent-input-title" className="text-base font-medium leading-6">
          {request.question}
        </h2>
        <fieldset className="mt-4 space-y-2" disabled={submitting}>
          {request.options.map(option => (
            <label
              key={option.id}
              className="flex cursor-pointer items-start gap-3 rounded border border-slate-200 px-3 py-2.5 text-sm transition hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-500"
            >
              <input
                type="radio"
                name="mogo-agent-input-option"
                className="mt-0.5 accent-slate-800 dark:accent-slate-200"
                checked={selectedOptionId === option.id}
                onChange={() => {
                  setSelectedOptionId(option.id);
                  setCustomInput('');
                }}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </fieldset>
        {request.allowCustomInput && (
          <input
            type="text"
            className="mt-3 w-full rounded border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500 focus:ring-1 focus:ring-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:focus:border-slate-400 dark:focus:ring-slate-400"
            placeholder={t('mogoAgentCustomInputPlaceholder')}
            aria-label={t('mogoAgentCustomInputPlaceholder')}
            value={customInput}
            disabled={submitting}
            onChange={event => {
              setCustomInput(event.target.value);
              if (event.target.value) setSelectedOptionId('');
            }}
          />
        )}
        <button
          className="button-primary mt-4 w-full"
          type="submit"
          aria-label={t('mogoAgentInputSubmit')}
          disabled={!canSubmit}
          autoFocus
        >
          {submitting ? t('mogoAgentInputSubmitting') : t('mogoAgentInputSubmit')}
        </button>
      </form>
    </dialog>
  );
}
