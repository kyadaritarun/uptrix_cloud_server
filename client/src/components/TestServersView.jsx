import React, { useState, useMemo } from 'react';
import {
  Boxes,
  Plus,
  Play,
  Square,
  RotateCw,
  Trash2,
  Terminal,
  ExternalLink,
  Database,
  Key,
  Search,
  X,
  AlertTriangle
} from 'lucide-react';
import PaginationBar from './PaginationBar';

export default function TestServersView({ servers = [], vpsStatus, onOpenCreate, onAction, onOpenTerminalForServer, onViewCredentials }) {
  const [filter, setFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'running' | 'stopped'
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(15);

  // 2-Step In-App Destroy Confirmation Modal (replaces window.confirm)
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteStep, setDeleteStep] = useState(1);
  const [isDeleting, setIsDeleting] = useState(false);

  const isServerRunning = (s) => s.state === 'running' || s.status?.toLowerCase().includes('up');

  const counts = useMemo(() => {
    const running = (servers || []).filter(isServerRunning).length;
    return { total: (servers || []).length, running, stopped: (servers || []).length - running };
  }, [servers]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (servers || []).filter((s) => {
      const matchesSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.image.toLowerCase().includes(q) ||
        (s.ports && s.ports.toLowerCase().includes(q));
      if (!matchesSearch) return false;
      if (statusFilter === 'running') return isServerRunning(s);
      if (statusFilter === 'stopped') return !isServerRunning(s);
      return true;
    });
  }, [servers, filter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  const getBadgeForImage = (image) => {
    if (image.includes('pgadmin')) return { label: 'pgAdmin 4 Web GUI', cls: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60' };
    if (image.includes('postgres')) return { label: 'PostgreSQL 16', cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60' };
    if (image.includes('ubuntu')) return { label: 'Ubuntu 24.04', cls: 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/60' };
    if (image.includes('debian')) return { label: 'Debian 12', cls: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60' };
    if (image.includes('alpine')) return { label: 'Alpine Linux', cls: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800/60' };
    if (image.includes('node')) return { label: 'Node.js 20', cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60' };
    if (image.includes('python')) return { label: 'Python 3.11', cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60' };
    if (image.includes('nginx')) return { label: 'Nginx Web Server', cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60' };
    return { label: image.split(':')[0], cls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60' };
  };

  const extractHostPort = (portsStr) => {
    if (!portsStr || portsStr === 'none') return null;
    const match = portsStr.match(/(?:0\.0\.0\.0:)?(\d+)->/);
    return match ? match[1] : null;
  };

  const handleExecuteDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await onAction(deleteTarget.id, 'delete');
      setDeleteTarget(null);
      setDeleteStep(1);
    } finally {
      setIsDeleting(false);
    }
  };

  const vpsHost = vpsStatus?.host && vpsStatus.host !== 'demo.uptrix.internal' ? vpsStatus.host : 'localhost';

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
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

        <button
          onClick={onOpenCreate}
          className="whitespace-nowrap flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-500/20 shrink-0"
        >
          <Plus size={16} />
          <span>Launch Server</span>
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      {servers.length > 0 && (
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
            {[
              { key: 'all', label: 'All', count: counts.total },
              { key: 'running', label: 'Running', count: counts.running },
              { key: 'stopped', label: 'Stopped', count: counts.stopped },
            ].map((f) => {
              if (f.key !== 'all' && f.count === 0) return null;
              return (
                <button
                  key={f.key}
                  onClick={() => { setStatusFilter(f.key); setCurrentPage(1); }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                    statusFilter === f.key
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  {f.label} <span className="ml-0.5 text-slate-400 dark:text-slate-500">{f.count}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-60">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search name, image, port..."
              value={filter}
              onChange={(e) => { setFilter(e.target.value); setCurrentPage(1); }}
              className="w-full pl-8 pr-7 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-2xs"
            />
            {filter && (
              <button
                onClick={() => { setFilter(''); setCurrentPage(1); }}
                title="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Server Cards Grid */}
      {servers.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/80 flex items-center justify-center mx-auto mb-4 text-indigo-600 dark:text-indigo-400">
            <Boxes size={26} />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">No Database Servers Launched</h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1.5 mb-5">
            Spin up PostgreSQL 16 databases, pgAdmin 4 Web GUIs, or isolated sandboxes with one click.
          </p>
          <button
            onClick={onOpenCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20"
          >
            <Plus size={15} />
            <span>Launch Your First Server</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center shadow-sm">
          <Search size={20} className="text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">No matching sandbox servers</p>
          <button
            onClick={() => { setFilter(''); setStatusFilter('all'); setCurrentPage(1); }}
            className="mt-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {paginated.map((server) => {
              const badge = getBadgeForImage(server.image);
              const isRunning = isServerRunning(server);
              const isPgAdmin = server.image.includes('pgadmin') || server.name.includes('pgadmin');
              const isProd = server.isProd || server.name.includes('-prod-');
              const hostPort = extractHostPort(server.ports);
              const webUrl = hostPort ? `http://${vpsHost}:${hostPort}` : null;

              return (
                <div
                  key={server.id}
                  className={`rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3.5 border ${
                    isRunning
                      ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      : 'bg-rose-50/75 dark:bg-rose-950/25 border-rose-200 dark:border-rose-900/50 border-l-4 border-l-rose-500'
                  }`}
                >
                  <div>
                    <div className="flex justify-between items-start mb-3 gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                          <h4 className={`text-sm sm:text-[15px] font-bold truncate ${isRunning ? 'text-slate-900 dark:text-white' : 'text-rose-900 dark:text-rose-200'}`}>
                            {server.name}
                          </h4>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider border ${
                            isProd
                              ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                          }`}>
                            {isProd ? 'Prod' : 'Sandbox'}
                          </span>
                        </div>
                      </div>

                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                        isRunning
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                          : 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
                      }`}>
                        {isRunning ? 'Running' : 'Stopped'}
                      </span>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800/80 rounded-xl p-3 flex flex-col gap-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-400 dark:text-slate-500 font-medium">Container ID</span>
                        <span className="font-mono text-slate-700 dark:text-slate-300 font-semibold">{server.id.slice(0, 12)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400 dark:text-slate-500 font-medium">Ports</span>
                        <span className="font-mono text-sky-600 dark:text-sky-400 font-semibold">{server.ports || 'Internal only'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400 dark:text-slate-500 font-medium">Status</span>
                        <span className="text-slate-600 dark:text-slate-400">{server.status || 'Active'}</span>
                      </div>
                    </div>

                    {isPgAdmin && (
                      <div className="mt-2.5 p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2">
                        <div className="truncate">
                          <span className="font-semibold block text-[11px]">pgAdmin Login</span>
                          <span className="font-mono text-[10px] text-blue-700 dark:text-blue-300">
                            {server.pgadminEmail || 'admin@uptrix.internal'} • {server.pgadminPassword || '(see credentials)'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {onViewCredentials && (
                            <button
                              onClick={() => onViewCredentials(server)}
                              className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-slate-800 transition shadow-2xs"
                              title="View .env keys & credentials"
                            >
                              <Key size={11} />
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
                              <ExternalLink size={11} />
                              <span>Open</span>
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {(server.image.includes('postgres') || server.name.includes('postgres') || server.dbConfig) && (
                      <div className="mt-2.5 p-2.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 text-xs text-sky-900 dark:text-sky-200 flex items-center justify-between gap-2">
                        <div className="truncate">
                          <span className="font-semibold text-[11px] flex items-center gap-1">
                            <Database size={12} className="text-sky-600 dark:text-sky-400" />
                            <span>PostgreSQL Connection</span>
                          </span>
                          <span className="font-mono text-[10px] text-sky-700 dark:text-sky-300 truncate block mt-0.5">
                            {server.dbConfig?.DB_USER || 'postgres'}@{server.dbConfig?.DB_HOST || vpsHost}:{hostPort || server.dbConfig?.DB_PORT || '5432'}/{server.dbConfig?.DB_NAME || 'postgres'}
                          </span>
                        </div>
                        {onViewCredentials && (
                          <button
                            onClick={() => onViewCredentials(server)}
                            className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 transition shadow-xs"
                            title="View complete .env variables"
                          >
                            <Key size={11} />
                            <span>.env</span>
                          </button>
                        )}
                      </div>
                    )}

                    {!isPgAdmin && !server.image.includes('postgres') && webUrl && isRunning && (
                      <div className="mt-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-2">
                        <span className="text-slate-500 font-mono text-[11px] truncate">{webUrl}</span>
                        <a
                          href={webUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          <ExternalLink size={11} />
                          <span>Visit</span>
                        </a>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      {isRunning ? (
                        <button
                          onClick={() => onAction(server.id, 'stop')}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors"
                        >
                          <Square size={11} className="text-rose-500 fill-current" />
                          <span>Stop</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => onAction(server.id, 'start')}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
                        >
                          <Play size={11} className="text-emerald-500 fill-current" />
                          <span>Start</span>
                        </button>
                      )}

                      <button
                        onClick={() => onAction(server.id, 'restart')}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700/80 transition-colors"
                      >
                        <RotateCw size={11} className="text-slate-600 dark:text-slate-300" />
                        <span>Restart</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {onViewCredentials && (
                        <button
                          onClick={() => onViewCredentials(server)}
                          title="View .env connection keys"
                          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 transition-colors"
                        >
                          <Key size={11} />
                          <span>.env</span>
                        </button>
                      )}

                      <button
                        onClick={() => onOpenTerminalForServer(server)}
                        title="Open interactive terminal inside container"
                        className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-900/60 hover:bg-indigo-100 transition-colors"
                      >
                        <Terminal size={11} />
                        <span>Shell</span>
                      </button>

                      <button
                        onClick={() => { setDeleteTarget(server); setDeleteStep(1); }}
                        title="Destroy container"
                        className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {filtered.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
              <PaginationBar
                totalItems={filtered.length}
                currentPage={safePage}
                itemsPerPage={itemsPerPage}
                onPageChange={setCurrentPage}
                onItemsPerPageChange={setItemsPerPage}
              />
            </div>
          )}
        </div>
      )}

      {/* 2-Step In-App Container Destroy Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <Trash2 size={17} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {deleteStep === 1 ? 'Destroy Server Container' : 'Final Warning: Confirm Destroy'}
                  </h3>
                  <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    Confirmation Step {deleteStep} of 2
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${deleteStep >= 1 ? 'bg-rose-500' : 'bg-slate-300 dark:bg-slate-700'}`} />
                <span className={`w-2.5 h-2.5 rounded-full ${deleteStep === 2 ? 'bg-rose-600 ring-2 ring-rose-300 dark:ring-rose-900' : 'bg-slate-300 dark:bg-slate-700'}`} />
              </div>
            </div>

            {deleteStep === 1 ? (
              <div className="space-y-4">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Are you sure you want to destroy <strong className="font-mono text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{deleteTarget.name}</strong>?
                </p>
                <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5 leading-relaxed">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>Container <strong className="font-mono">{deleteTarget.id.slice(0, 12)}</strong> ({deleteTarget.image}) will be stopped and removed.</span>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => { setDeleteTarget(null); setDeleteStep(1); }}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteStep(2)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 shadow-sm transition"
                  >
                    Proceed to Step 2 (1/2) →
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl text-xs text-rose-800 dark:text-rose-300 leading-relaxed flex items-start gap-2.5">
                  <AlertTriangle size={17} className="shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                  <div>
                    <strong className="block font-bold text-rose-900 dark:text-rose-200 mb-1">Permanent Removal:</strong>
                    Container <strong className="font-mono">{deleteTarget.name}</strong> and its internal sandbox data will be permanently destroyed.
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setDeleteStep(1)}
                    disabled={isDeleting}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition"
                  >
                    ← Back
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setDeleteTarget(null); setDeleteStep(1); }}
                      disabled={isDeleting}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={handleExecuteDelete}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-sm transition disabled:opacity-50"
                    >
                      <Trash2 size={13} />
                      <span>{isDeleting ? 'Destroying...' : 'Confirm Destroy (2/2)'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
