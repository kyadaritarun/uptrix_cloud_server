import React, { useState } from 'react';
import { Boxes, Plus, Play, Square, RotateCw, Trash2, Terminal, ExternalLink, Database, Server, Key, FileCode } from 'lucide-react';

export default function TestServersView({ servers, vpsStatus, onOpenCreate, onAction, onOpenTerminalForServer, onViewCredentials }) {
  const [filter, setFilter] = useState('');

  const filtered = (servers || []).filter(s => 
    s.name.toLowerCase().includes(filter.toLowerCase()) || 
    s.image.toLowerCase().includes(filter.toLowerCase())
  );

  const getBadgeForImage = (image) => {
    if (image.includes('pgadmin')) return { label: 'pgAdmin 4 Web GUI', cls: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60' };
    if (image.includes('postgres')) return { label: 'PostgreSQL 16', cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60' };
    if (image.includes('ubuntu')) return { label: 'Ubuntu 24.04', cls: 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/60' };
    if (image.includes('debian')) return { label: 'Debian 12', cls: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60' };
    if (image.includes('alpine')) return { label: 'Alpine Linux', cls: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800/60' };
    if (image.includes('node')) return { label: 'Node.js 20', cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60' };
    if (image.includes('python')) return { label: 'Python 3.11', cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60' };
    if (image.includes('nginx')) return { label: 'Nginx Web Server', cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60' };
    return { label: image.split(':')[0], cls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60' };
  };

  const extractHostPort = (portsStr) => {
    if (!portsStr || portsStr === 'none') return null;
    // Match e.g. "0.0.0.0:5050->80/tcp" or "5050->80"
    const match = portsStr.match(/(?:0\.0\.0\.0:)?(\d+)->/);
    return match ? match[1] : null;
  };

  const vpsHost = vpsStatus?.host && vpsStatus.host !== 'demo.uptrix.internal' ? vpsStatus.host : 'localhost';

  return (
    <div className="flex flex-col gap-6">
      {/* Header bar */}
      <div className="-mt-3 sm:-mt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Boxes size={18} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            PostgreSQL Databases &amp; pgAdmin 4 Services
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Deploy instant PostgreSQL 16 databases and pgAdmin 4 Web GUIs directly on your VPS.
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <input
            type="text"
            placeholder="Search servers..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full sm:w-60 px-3.5 py-2 rounded-xl text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-sm"
          />
          <button 
            onClick={onOpenCreate}
            className="whitespace-nowrap flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-500/20"
          >
            <Plus size={16} />
            Launch Server
          </button>
        </div>
      </div>

      {/* Server Cards Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/80 flex items-center justify-center mx-auto mb-4 text-indigo-600 dark:text-indigo-400">
            <Boxes size={28} />
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">No Database Servers Found</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1.5 mb-6">
            You haven't launched any database services yet. Click below to launch pgAdmin 4 or PostgreSQL 16!
          </p>
          <button 
            onClick={onOpenCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20"
          >
            <Plus size={16} />
            Launch Your First Server
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((server) => {
            const badge = getBadgeForImage(server.image);
            const isRunning = server.state === 'running' || server.status?.toLowerCase().includes('up');
            const isPgAdmin = server.image.includes('pgadmin') || server.name.includes('pgadmin');
            const isProd = server.isProd || server.name.includes('-prod-');
            const hostPort = extractHostPort(server.ports);
            const webUrl = hostPort ? `http://${vpsHost}:${hostPort}` : null;

            return (
              <div 
                key={server.id} 
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className={`w-2 h-2 rounded-full ${isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                        <h4 className="text-base font-bold text-slate-900 dark:text-white truncate max-w-[190px]">
                          {server.name}
                        </h4>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider border ${
                          isProd
                            ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                        }`}>
                          {isProd ? 'Prod Server' : 'Sandbox'}
                        </span>
                      </div>
                    </div>

                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                      isRunning 
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60' 
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    }`}>
                      {isRunning ? 'Running' : 'Stopped'}
                    </span>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800/80 rounded-xl p-3 flex flex-col gap-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400 dark:text-slate-500 font-medium">Container ID:</span>
                      <span className="font-mono text-slate-700 dark:text-slate-300 font-semibold">{server.id.slice(0, 12)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400 dark:text-slate-500 font-medium">Port Forwarding:</span>
                      <span className="font-mono text-sky-600 dark:text-sky-400 font-semibold">{server.ports || 'Internal only'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400 dark:text-slate-500 font-medium">Status:</span>
                      <span className="text-slate-600 dark:text-slate-400">{server.status || 'Active'}</span>
                    </div>
                  </div>

                  {/* pgAdmin Specific Info Pill */}
                  {isPgAdmin && (
                    <div className="mt-2.5 p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2">
                      <div className="truncate">
                        <span className="font-semibold block text-[11px]">pgAdmin Login:</span>
                        <span className="font-mono text-[10px] text-blue-700 dark:text-blue-300">
                          {server.pgadminEmail || 'admin@uptrix.internal'} • {server.pgadminPassword || '(see credentials)'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onViewCredentials && (
                          <button
                            onClick={() => onViewCredentials(server)}
                            className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-slate-800 transition shadow-2xs"
                            title="View .env keys & connection credentials"
                          >
                            <Key size={12} />
                            <span>.env</span>
                          </button>
                        )}
                        {webUrl && isRunning && (
                          <a 
                            href={webUrl} 
                            target="_blank" 
                            rel="noreferrer"
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 transition shadow-xs"
                          >
                            <ExternalLink size={12} />
                            <span>Open</span>
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {/* PostgreSQL Specific Info Pill */}
                  {(server.image.includes('postgres') || server.name.includes('postgres') || server.dbConfig) && (
                    <div className="mt-2.5 p-2.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 text-xs text-sky-900 dark:text-sky-200 flex items-center justify-between gap-2">
                      <div className="truncate">
                        <span className="font-semibold block text-[11px] flex items-center gap-1">
                          <Database size={12} className="text-sky-600 dark:text-sky-400" />
                          <span>PostgreSQL Connection:</span>
                        </span>
                        <span className="font-mono text-[10px] text-sky-700 dark:text-sky-300 truncate block">
                          {server.dbConfig?.DB_USER || 'postgres'}@{server.dbConfig?.DB_HOST || vpsHost}:{hostPort || server.dbConfig?.DB_PORT || '5432'}/{server.dbConfig?.DB_NAME || 'postgres'}
                        </span>
                      </div>
                      {onViewCredentials && (
                        <button
                          onClick={() => onViewCredentials(server)}
                          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 transition shadow-xs"
                          title="View complete .env variables & connection details"
                        >
                          <Key size={12} />
                          <span>.env Keys</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Generic Web UI Link for other containers with exposed ports */}
                  {!isPgAdmin && !server.image.includes('postgres') && webUrl && isRunning && (
                    <div className="mt-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between">
                      <span className="text-slate-500 font-mono text-[11px] truncate">{webUrl}</span>
                      <a 
                        href={webUrl} 
                        target="_blank" 
                        rel="noreferrer"
                        className="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <ExternalLink size={12} />
                        <span>Visit</span>
                      </a>
                    </div>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    {isRunning ? (
                      <button 
                        onClick={() => onAction(server.id, 'stop')}
                        title="Stop container"
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors"
                      >
                        <Square size={13} className="text-rose-500" />
                        <span>Stop</span>
                      </button>
                    ) : (
                      <button 
                        onClick={() => onAction(server.id, 'start')}
                        title="Start container"
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
                      >
                        <Play size={13} className="text-emerald-500" />
                        <span>Start</span>
                      </button>
                    )}

                    <button 
                      onClick={() => onAction(server.id, 'restart')}
                      title="Restart container"
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700/80 transition-colors"
                    >
                      <RotateCw size={13} className="text-slate-500" />
                      <span>Restart</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {onViewCredentials && (
                      <button 
                        onClick={() => onViewCredentials(server)}
                        title="View .env connection keys"
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
                      >
                        <Key size={13} className="text-emerald-500" />
                        <span>.env</span>
                      </button>
                    )}

                    <button 
                      onClick={() => onOpenTerminalForServer(server)}
                      title="Open interactive terminal inside container"
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-900/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
                    >
                      <Terminal size={13} className="text-indigo-500" />
                      <span>Shell</span>
                    </button>

                    <button 
                      onClick={() => {
                        const confirm1 = window.confirm(`Step 1 of 2: Are you sure you want to destroy container "${server.name}"?`);
                        if (!confirm1) return;
                        const confirm2 = window.confirm(`Step 2 of 2: FINAL WARNING: Container "${server.name}" and all internal sandbox data will be destroyed. Confirm?`);
                        if (!confirm2) return;
                        onAction(server.id, 'delete');
                      }}
                      title="Destroy container (2-step confirmation)"
                      className="p-1.5 rounded-lg text-xs text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
