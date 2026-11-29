import React from 'react';
import { Globe, Database, Box, Shield, CheckCircle2, RotateCw, Terminal, Sparkles } from 'lucide-react';

export default function DaemonHealthRadar({ daemons, onQuickAction, onNavigateTab }) {
  const defaultDaemons = [
    {
      id: 'nginx',
      name: 'Nginx Web Server',
      service: 'nginx',
      port: '80, 443',
      status: 'active',
      isListening: true,
      description: 'Edge reverse proxy & SSL gateway'
    },
    {
      id: 'postgresql',
      name: 'PostgreSQL Database',
      service: 'postgresql',
      port: '5432',
      status: 'active',
      isListening: true,
      description: 'Database engine & persistent store'
    },
    {
      id: 'docker',
      name: 'Docker Engine',
      service: 'docker',
      port: 'Socket / 2375',
      status: 'active',
      isListening: true,
      description: 'App container isolation sandbox'
    },
    {
      id: 'ssh',
      name: 'OpenSSH Daemon',
      service: 'ssh',
      port: '22',
      status: 'active',
      isListening: true,
      description: 'Encrypted SSH command link'
    }
  ];

  const list = daemons && daemons.length > 0 ? daemons : defaultDaemons;
  const activeCount = list.filter(d => d.status === 'active').length;
  const allHealthy = activeCount === list.length;

  const getDaemonIcon = (id) => {
    switch (id) {
      case 'nginx':
        return <Globe size={16} className="text-emerald-600 dark:text-emerald-400" />;
      case 'postgresql':
        return <Database size={16} className="text-sky-600 dark:text-sky-400" />;
      case 'docker':
        return <Box size={16} className="text-cyan-600 dark:text-cyan-400" />;
      case 'ssh':
        return <Shield size={16} className="text-indigo-600 dark:text-indigo-400" />;
      default:
        return <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />;
    }
  };

  const handleAction = (id) => {
    switch (id) {
      case 'nginx':
        if (onQuickAction) onQuickAction('Reload Nginx', 'nginx -t && systemctl reload nginx');
        break;
      case 'docker':
        if (onQuickAction) onQuickAction('Clean Docker System', 'docker system prune -f');
        break;
      case 'ssh':
        if (onNavigateTab) onNavigateTab('terminal');
        break;
      default:
        break;
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4 h-full">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
            allHealthy
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400'
          }`}>
            <Shield size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight truncate">
                Daemon &amp; Port Health Radar
              </h3>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                allHealthy
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${allHealthy ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                {activeCount}/{list.length} Online
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Live systemd states &amp; open sockets
            </p>
          </div>
        </div>

        {onNavigateTab && (
          <button
            onClick={() => onNavigateTab('processes')}
            className="shrink-0 whitespace-nowrap px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            All Services →
          </button>
        )}
      </div>

      {/* Grid of 4 Daemon Cards (2x2 when side-by-side) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
        {list.map((daemon) => {
          const isActive = daemon.status === 'active';
          const shortTitle = daemon.id === 'nginx' ? 'Nginx Web'
            : daemon.id === 'postgresql' ? 'PostgreSQL'
            : daemon.id === 'docker' ? 'Docker'
            : daemon.id === 'ssh' ? 'OpenSSH'
            : daemon.name;

          return (
            <div
              key={daemon.id || daemon.service}
              className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 transition-all group ${
                isActive
                  ? 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  : 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 border-l-4 border-l-rose-500'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0 shadow-2xs">
                      {getDaemonIcon(daemon.id)}
                    </div>
                    <span title={daemon.name} className={`text-xs font-bold truncate ${isActive ? 'text-slate-900 dark:text-white' : 'text-rose-900 dark:text-rose-200'}`}>
                      {shortTitle}
                    </span>
                  </div>

                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                    isActive
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                    {isActive ? 'Active' : 'Offline'}
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 line-clamp-1">
                  {daemon.description}
                </p>
              </div>

              <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                  <span className={`w-1.5 h-1.5 rounded-full ${daemon.isListening ? 'bg-sky-500' : 'bg-slate-400'}`} />
                  <span>:{daemon.port}</span>
                </div>

                {daemon.id !== 'postgresql' && (
                  <button
                    onClick={() => handleAction(daemon.id)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 transition-colors"
                  >
                    {daemon.id === 'nginx' && (<><RotateCw size={10} /><span>Reload</span></>)}
                    {daemon.id === 'docker' && (<><Sparkles size={10} /><span>Prune</span></>)}
                    {daemon.id === 'ssh' && (<><Terminal size={10} /><span>Shell</span></>)}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
