import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const paragraphClassName = 'my-2 first:mt-0 last:mb-0';

export function AgentMarkdownMessage({ children }) {
  return (
    <div className="mr-auto min-w-0 max-w-[82%] break-words rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-6 dark:border-slate-800 dark:bg-slate-950">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children: content }) => <h1 className="mb-2 mt-3 text-lg font-semibold first:mt-0">{content}</h1>,
          h2: ({ children: content }) => <h2 className="mb-2 mt-3 text-base font-semibold first:mt-0">{content}</h2>,
          h3: ({ children: content }) => <h3 className="mb-1.5 mt-3 text-sm font-semibold first:mt-0">{content}</h3>,
          h4: ({ children: content }) => <h4 className="mb-1 mt-2 text-sm font-medium first:mt-0">{content}</h4>,
          h5: ({ children: content }) => <h5 className="mb-1 mt-2 text-sm font-medium first:mt-0">{content}</h5>,
          h6: ({ children: content }) => <h6 className="mb-1 mt-2 text-sm font-medium text-slate-600 first:mt-0 dark:text-slate-300">{content}</h6>,
          p: ({ children: content }) => <p className={paragraphClassName}>{content}</p>,
          ul: ({ children: content, className }) => <ul className={`my-2 list-disc space-y-1 pl-5 ${className || ''}`}>{content}</ul>,
          ol: ({ children: content, className }) => <ol className={`my-2 list-decimal space-y-1 pl-5 ${className || ''}`}>{content}</ol>,
          li: ({ children: content, className }) => <li className={`pl-0.5 ${className || ''}`}>{content}</li>,
          blockquote: ({ children: content }) => <blockquote className="my-2 border-l-2 border-slate-300 pl-3 text-slate-600 dark:border-slate-700 dark:text-slate-300">{content}</blockquote>,
          a: ({ children: content, ...props }) => (
            <a {...props} className="text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900 dark:text-blue-300 dark:decoration-blue-700 dark:hover:text-blue-200" target="_blank" rel="noreferrer">
              {content}
            </a>
          ),
          pre: ({ children: content }) => <pre className="my-2 max-w-full overflow-x-auto rounded border border-slate-200 bg-slate-50 p-3 text-xs leading-5 dark:border-slate-700 dark:bg-slate-900">{content}</pre>,
          code: ({ children: content, className }) => {
            const block = className?.startsWith('language-');
            return block ? <code className={`${className} font-mono`}>{content}</code> : <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] dark:bg-slate-800">{content}</code>;
          },
          table: ({ children: content }) => (
            <div className="my-2 max-w-full overflow-x-auto">
              <table className="min-w-full border-collapse text-left text-xs">{content}</table>
            </div>
          ),
          thead: ({ children: content }) => <thead className="bg-slate-100 dark:bg-slate-900">{content}</thead>,
          th: ({ children: content }) => <th className="border border-slate-200 px-2 py-1.5 font-semibold dark:border-slate-700">{content}</th>,
          td: ({ children: content }) => <td className="border border-slate-200 px-2 py-1.5 align-top dark:border-slate-700">{content}</td>,
          hr: () => <hr className="my-3 border-slate-200 dark:border-slate-700" />,
          input: props => <input {...props} className="mr-1 align-middle accent-slate-700 dark:accent-slate-300" />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
