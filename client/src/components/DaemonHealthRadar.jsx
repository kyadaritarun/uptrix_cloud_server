import React from 'react';
import { Globe, Database, Box, Shield, CheckCircle2 } from 'lucide-react';

export default function DaemonHealthRadar({ daemons, onQuickAction, onNavigateTab }) {
  // Fallback defaults if daemons array is not yet populated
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

  const getDaemonIcon = (id) => {
    switch (id) {
      case 'nginx':
        return <Globe size={18} className="text-emerald-500" />;
      case 'postgresql':
        return <Database size={18} className="text-sky-500" />;
      case 'docker':
        return <Box size={18} className="text-cyan-500" />;
      case 'ssh':
        return <Shield size={18} className="text-indigo-500" />;
      default:
        return <CheckCircle2 size={18} className="text-emerald-500" />;
    }
  };

  const handleAction = (id) => {
    switch (id) {
      case 'nginx':
        if (onQuickAction) onQuickAction('Reload Nginx', 'nginx -t && systemctl reload nginx');
        break;
      case 'postgresql':
        if (onNavigateTab) onNavigateTab('test-servers');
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
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-xs">
            <Shield size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                Daemon & Port Health Radar
              </h3>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {activeCount}/{list.length} Online
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Live status of primary daemons and listening network sockets
            </p>
          </div>
        </div>

        <div className="text-xs text-slate-400 dark:text-slate-500 font-mono">
          All sockets bound to systemd
        </div>
      </div>

      {/* Grid of 4 Service Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {list.map((daemon) => {
          const isActive = daemon.status === 'active';

          return (
            <div
              key={daemon.id || daemon.service}
              className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800/80 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-all group"
            >
              <div>
                {/* Title & Icon */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0">
                      {getDaemonIcon(daemon.id)}
                    </div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {daemon.name}
                    </span>
                  </div>

                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                    isActive 
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800' 
                      : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                  }`}>
                    <span className={`w-1 h-1 rounded-full ${isActive ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                    {isActive ? 'Active' : 'Offline'}
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 line-clamp-1">
                  {daemon.description}
                </p>
              </div>

              {/* Port & Quick Action */}
              <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                  <span>Port {daemon.port}</span>
                </div>

                {daemon.id !== 'postgresql' && (
                  <button
                    onClick={() => handleAction(daemon.id)}
                    title="Trigger maintenance or inspect"
                    className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform"
                  >
                    {daemon.id === 'nginx' && <span>Reload</span>}
                    {daemon.id === 'docker' && <span>Prune</span>}
                    {daemon.id === 'ssh' && <span>Terminal</span>}
                    <span>→</span>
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
