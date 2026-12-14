import React, { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  extractCollapsibleJsonSegmentsForDisplay,
  formatJsonForDisplay,
} from '@mogo/mogo-agent-core';

const VALUE_TOKENS = Object.freeze({
  string: { open: '"', close: '"', collapsed: '"…"' },
  array: { open: '[', close: ']', collapsed: '[…]', emptyExpanded: '[]' },
});

export function ProviderJson({
  rawJson,
  expandInstructionsLabel,
  collapseInstructionsLabel,
  expandToolsLabel,
  collapseToolsLabel,
}) {
  const [expandedFields, setExpandedFields] = useState({});
  const segments = useMemo(
    () => extractCollapsibleJsonSegmentsForDisplay(rawJson),
    [rawJson],
  );

  if (!segments) {
    return (
      <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">
        {formatJsonForDisplay(rawJson)}
      </pre>
    );
  }

  const fieldActionLabels = {
    instructions: [expandInstructionsLabel, collapseInstructionsLabel],
    tools: [expandToolsLabel, collapseToolsLabel],
  };

  return (
    <div className="min-w-0 font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">
      <div>{'{'}</div>
      {segments.map((segment, index) => {
        if (segment.kind === 'json') {
          return (
            <pre
              key={`json-${index}`}
              className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200"
            >
              {segment.text}
              {segment.hasTrailingComma ? ',' : ''}
            </pre>
          );
        }

        const isExpanded = Boolean(expandedFields[segment.name]);
        const [expandLabel, collapseLabel] = fieldActionLabels[segment.name] || [];
        const actionLabel = isExpanded ? collapseLabel : expandLabel;
        const tokens = VALUE_TOKENS[segment.valueType] || VALUE_TOKENS.string;
        const isEmptyArray = segment.valueType === 'array' && !segment.content;
        const comma = segment.hasTrailingComma ? ',' : '';

        return (
          <React.Fragment key={segment.name}>
            <div className="flex min-w-0 items-start pl-4">
              <button
                type="button"
                className="inline-flex min-w-0 cursor-pointer items-center rounded-sm text-emerald-700 outline-none hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300"
                aria-expanded={isExpanded}
                aria-label={actionLabel}
                title={actionLabel}
                onClick={() =>
                  setExpandedFields(prev => ({
                    ...prev,
                    [segment.name]: !prev[segment.name],
                  }))
                }
              >
                <ChevronRight
                  className={`mr-1 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${isExpanded ? 'rotate-90' : ''}`}
                  size={13}
                  aria-hidden="true"
                />
                <span>&quot;{segment.name}&quot;</span>
              </button>
              <span>
                :{' '}
                {!isExpanded
                  ? `${tokens.collapsed}${comma}`
                  : isEmptyArray
                    ? `${tokens.emptyExpanded}${comma}`
                    : tokens.open}
              </span>
            </div>

            {isExpanded && !isEmptyArray && (
              <div className="my-1 ml-8 mr-2 border-l-2 border-slate-300 pl-3 dark:border-slate-700">
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">
                  {segment.content}
                </pre>
                <div>
                  {tokens.close}
                  {comma}
                </div>
              </div>
            )}
          </React.Fragment>
        );
      })}
      <div>{'}'}</div>
    </div>
  );
}
