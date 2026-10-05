import React, { useEffect, useRef } from 'react';
import { X, FileText } from 'lucide-react';

export default function LogsModal({ isOpen, onClose, app }) {
  const logEndRef = useRef(null);

  useEffect(() => {
    if (isOpen && logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, app?.logs]);

  if (!isOpen || !app) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn" onClick={onClose}>
      <div 
        className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-slate-800 dark:text-slate-100 animate-scaleUp"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800/80 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <FileText size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{app.name} — Build & Runtime Logs</h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Status: {app.status} • Port: {app.port}
              </span>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-0 bg-[#070a12]">
          <div className="p-5 font-mono text-xs leading-relaxed text-slate-300 h-96 overflow-y-auto space-y-1">
            {(!app.logs || app.logs.length === 0) ? (
              <span className="text-slate-500">No logs recorded yet.</span>
            ) : (
              app.logs.map((line, idx) => (
                <div 
                  key={idx} 
                  className={
                    line.includes('❌') || line.toLowerCase().includes('error') ? 'text-rose-400' : 
                    line.includes('✅') || line.includes('SUCCESS') ? 'text-emerald-400' : 
                    line.includes('🚀') || line.includes('INFO') ? 'text-sky-400' : 'text-slate-300'
                  }
                >
                  {line}
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex justify-end">
          <button 
            type="button" 
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors shadow-xs"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
