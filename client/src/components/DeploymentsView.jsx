import React, { useState } from 'react';
import { Rocket, Plus, GitBranch, Globe, RotateCw, Square, Trash2, FileText, Search, X, RefreshCw } from 'lucide-react';
import ManageDomainsModal from './ManageDomainsModal';

export default function DeploymentsView({ deployments = [], onOpenDeploy, onAction, onOpenLogs, onRefresh }) {
  const [search, setSearch] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedDomainApp, setSelectedDomainApp] = useState(null);

  const handleRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const filtered = (deployments || []).filter((app) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase().trim();
    return (
      (app.name && app.name.toLowerCase().includes(q)) ||
      (app.domain && app.domain.toLowerCase().includes(q)) ||
      (app.port && String(app.port).includes(q)) ||
      (app.type && app.type.toLowerCase().includes(q)) ||
      (app.branch && app.branch.toLowerCase().includes(q)) ||
      (app.status && app.status.toLowerCase().includes(q))
    );
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Rocket size={22} className="text-cyan-600 dark:text-cyan-400" />
            App Deployments & Production Pipelines
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Deploy full web apps, APIs, and background workers directly from Git or local builds with zero manual server configuration.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search deployments..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-8 py-2 rounded-xl text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-sm"
            />
            {search && (
              <button 
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {onRefresh && (
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              title="Refresh deployments list"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-all disabled:opacity-50 shrink-0"
            >
              <RefreshCw size={14} className={isRefreshing ? 'animate-spin text-indigo-500' : 'text-slate-400'} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}

          <button 
            onClick={onOpenDeploy}
            className="whitespace-nowrap flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20 shrink-0"
          >
            <Plus size={16} />
            Deploy New App
          </button>
        </div>
      </div>

      {deployments.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/80 flex items-center justify-center mx-auto mb-4 text-cyan-600 dark:text-cyan-400">
            <Rocket size={28} />
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">No Applications Deployed Yet</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1.5 mb-6">
            Deploy your first web application from GitHub or Docker with one click.
          </p>
          <button 
            onClick={onOpenDeploy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20"
          >
            <Plus size={16} />
            Deploy Now
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-3 text-slate-400">
            <Search size={22} />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">No deployments found</h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 mb-4">
            No applications match your search for "{search}".
          </p>
          <button
            onClick={() => setSearch('')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            Clear Search
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filtered.map((app) => {
            const isHealthy = app.status === 'healthy';
            const isDeploying = app.status === 'deploying';

            return (
              <div 
                key={app.id} 
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col gap-4"
              >
                <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/80 flex items-center justify-center text-cyan-600 dark:text-cyan-400 shadow-sm shrink-0">
                      <Globe size={20} />
                    </div>

                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h4 className="text-base font-bold text-slate-900 dark:text-white">{app.name}</h4>
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                          isHealthy 
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60' 
                            : isDeploying 
                            ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60' 
                            : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
                        }`}>
                          {isHealthy ? 'Healthy & Serving' : isDeploying ? 'Deploying...' : app.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 mt-1 flex-wrap">
                        <span className="flex items-center gap-1 font-medium">
                          <GitBranch size={13} className="text-slate-400" />
                          {app.branch || 'main'}
                        </span>
                        <span>Type: <strong className="font-semibold text-slate-700 dark:text-slate-300">{app.type || 'Node.js'}</strong></span>
                        <span>Port: <strong className="font-mono font-bold text-sky-600 dark:text-sky-400">{app.port || 3000}</strong></span>
                        {app.domain && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>Domains:</span>
                            {String(app.domain).split(/[\s,]+/).filter(Boolean).map((d) => (
                              <a
                                key={d}
                                href={`http://${d}`}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono text-slate-700 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-[11px] hover:underline"
                              >
                                {d}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button 
                      onClick={() => onOpenLogs(app)}
                      title="View build and runtime logs"
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700/80 transition-colors"
                    >
                      <FileText size={13} className="text-slate-500" />
                      <span>Logs</span>
                    </button>

                    <button 
                      onClick={() => setSelectedDomainApp(app)}
                      title="Manage subdomains and Let's Encrypt SSL"
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/80 hover:bg-cyan-100 dark:hover:bg-cyan-900/60 transition-colors"
                    >
                      <Globe size={13} className="text-cyan-500" />
                      <span>Domains</span>
                    </button>

                    <button 
                      onClick={() => onAction(app.id, 'redeploy')}
                      title="Pull latest code from Git and rebuild"
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/80 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors"
                    >
                      <RotateCw size={13} className="text-sky-500" />
                      <span>Redeploy</span>
                    </button>

                    <button 
                      onClick={() => onAction(app.id, 'restart')}
                      title="Restart application"
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700/80 transition-colors"
                    >
                      <span>Restart</span>
                    </button>

                    <button 
                      onClick={() => onAction(app.id, 'stop')}
                      title="Stop application"
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors"
                    >
                      <Square size={13} className="text-rose-500" />
                      <span>Stop</span>
                    </button>

                    <button 
                      onClick={() => onAction(app.id, 'delete')}
                      title="Remove deployment"
                      className="p-1.5 rounded-lg text-xs text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Recent build logs snippet preview */}
                {app.logs && app.logs.length > 0 && (
                  <div className="bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-4">
                    <span className="truncate">
                      {app.logs[app.logs.length - 1]}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                      Last updated: {new Date(app.lastDeployed).toLocaleTimeString()}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {selectedDomainApp && (
        <ManageDomainsModal
          app={selectedDomainApp}
          onClose={() => setSelectedDomainApp(null)}
          onUpdated={onRefresh}
        />
      )}
    </div>
  );
}
