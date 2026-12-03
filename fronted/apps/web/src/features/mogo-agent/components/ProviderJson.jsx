import React, { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  extractJsonStringFieldForDisplay,
  formatJsonForDisplay,
} from '@mogo/mogo-agent-core';

export function ProviderJson({
  rawJson,
  expandInstructionsLabel,
  collapseInstructionsLabel,
}) {
  const [instructionsExpanded, setInstructionsExpanded] = useState(false);
  const formattedJson = useMemo(
    () => extractJsonStringFieldForDisplay(rawJson, 'instructions'),
    [rawJson],
  );

  if (!formattedJson) {
    return (
      <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">
        {formatJsonForDisplay(rawJson)}
      </pre>
    );
  }

  const hasFieldsAfter = Boolean(formattedJson.fieldsAfter);
  const instructionsActionLabel = instructionsExpanded
    ? collapseInstructionsLabel
    : expandInstructionsLabel;

  return (
    <div className="min-w-0 font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">
      <div>{'{'}</div>
      {formattedJson.fieldsBefore && (
        <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">
          {formattedJson.fieldsBefore},
        </pre>
      )}
      <div className="flex min-w-0 items-start pl-4">
        <button
          type="button"
          className="inline-flex min-w-0 cursor-pointer items-center rounded-sm text-emerald-700 outline-none hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300"
          aria-expanded={instructionsExpanded}
          aria-label={instructionsActionLabel}
          title={instructionsActionLabel}
          onClick={() => setInstructionsExpanded(expanded => !expanded)}
        >
          <ChevronRight
            className={`mr-1 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${instructionsExpanded ? 'rotate-90' : ''}`}
            size={13}
            aria-hidden="true"
          />
          <span>&quot;instructions&quot;</span>
        </button>
        <span>: {instructionsExpanded ? '"' : '"…"'}{!instructionsExpanded && hasFieldsAfter ? ',' : ''}</span>
      </div>

      {instructionsExpanded && (
        <div className="my-1 ml-8 mr-2 border-l-2 border-slate-300 pl-3 dark:border-slate-700">
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">
            {formattedJson.value}
          </pre>
          <div>&quot;{hasFieldsAfter ? ',' : ''}</div>
        </div>
      )}

      {formattedJson.fieldsAfter && (
        <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">
          {formattedJson.fieldsAfter}
        </pre>
      )}
      <div>{'}'}</div>
    </div>
  );
}
