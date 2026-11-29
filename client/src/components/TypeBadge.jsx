import React from 'react';

const TYPE_STYLES = {
  'Node.js':    { dot: 'bg-emerald-500', cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70' },
  'Python':     { dot: 'bg-amber-500',   cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70' },
  'Dockerfile': { dot: 'bg-sky-500',     cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/70' },
  'Static':     { dot: 'bg-violet-500',  cls: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/70' },
};

/** Highlighted stack badge with distinct colors per deployment runtime. */
export default function TypeBadge({ type }) {
  const label = type || 'Node.js';
  const st = TYPE_STYLES[label] || {
    dot: 'bg-slate-400',
    cls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
  };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${st.cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
      {label}
    </span>
  );
}
