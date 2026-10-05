import React from 'react';
import { Activity, Plus, LogIn, LogOut, Sun, Moon } from 'lucide-react';

export default function Navbar({ vpsStatus, metrics, theme, onToggleTheme, onOpenConnect, onOpenCreateServer, onOpenDeploy, onLogout }) {
  const isDemo = vpsStatus.mode === 'demo';

  return (
    <header className="h-[68px] min-h-[68px] max-h-[68px] box-border px-6 flex items-center justify-between bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800/80 sticky top-0 z-20 transition-colors duration-200">
      {/* Breadcrumb Info */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-500 dark:text-slate-400">
          <span>Uptrix Cloud</span>
          <span className="text-slate-300 dark:text-slate-600 font-normal">/</span>
          <span className="text-slate-800 dark:text-slate-100 font-bold">Production VPS Control Plane</span>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-2.5">
        {/* White / Dark Theme Toggle */}
        <button 
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to White Theme'}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors shadow-sm"
        >
          {theme === 'light' ? (
            <>
              <Moon size={14} className="text-indigo-600 dark:text-indigo-400" />
              <span>Dark Mode</span>
            </>
          ) : (
            <>
              <Sun size={14} className="text-amber-500" />
              <span>White Theme</span>
            </>
          )}
        </button>

        {/* VPS Connection Config Button */}
        <button 
          onClick={onOpenConnect}
          title="Connect real VPS or switch to demo"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors shadow-sm"
        >
          <LogIn size={14} className="text-slate-500 dark:text-slate-400" />
          <span>{isDemo ? 'Attach Real VPS' : 'VPS Config'}</span>
        </button>

        {/* Deploy App Button */}
        <button 
          onClick={onOpenDeploy}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/80 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors shadow-sm"
        >
          <Activity size={14} className="text-sky-600 dark:text-sky-400" />
          <span>Deploy App</span>
        </button>

        {/* New Test Server Button */}
        <button 
          onClick={onOpenCreateServer}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 transition-all shadow-sm shadow-indigo-500/20"
        >
          <Plus size={14} />
          <span>New Server</span>
        </button>

        {/* Sign out */}
        {onLogout && (
          <button
            onClick={onLogout}
            title="Sign out"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-300 transition-colors shadow-sm"
          >
            <LogOut size={14} />
            <span>Sign out</span>
          </button>
        )}
      </div>
    </header>
  );
}
