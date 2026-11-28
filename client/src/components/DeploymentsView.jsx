import React, { useState, useMemo } from 'react';
import { Rocket, Plus, GitBranch, Globe, RotateCw, Square, Trash2, FileText, Search, X, RefreshCw, AlertTriangle, ChevronLeft, ChevronRight, MoreHorizontal, Play, Clock, ArrowUpDown, ExternalLink } from 'lucide-react';
import ManageDomainsModal from './ManageDomainsModal';

/* ─── helpers ─── */
function timeAgo(dateStr) {
  if (!dateStr) return null;
  const diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 0) return 'just now';
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

const SORT_OPTIONS = [
  { key: 'recent', label: 'Last Deployed' },
  { key: 'name',   label: 'Name A-Z' },
  { key: 'status', label: 'Status' },
];
const statusOrder = { deploying: 0, failed: 1, healthy: 2, stopped: 3 };

const FILTERS = ['all', 'healthy', 'stopped', 'failed', 'deploying'];
const FILTER_LABELS = { all: 'All', healthy: 'Running', stopped: 'Stopped', failed: 'Errored', deploying: 'Deploying' };

const TYPE_STYLES = {
  'Node.js':    { dot: 'bg-emerald-500', cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70' },
  'Python':     { dot: 'bg-amber-500',   cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70' },
  'Dockerfile': { dot: 'bg-sky-500',     cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/70' },
  'Static':     { dot: 'bg-violet-500',  cls: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/70' },
};

function TypeBadge({ type }) {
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

export default function DeploymentsView({ deployments = [], onOpenDeploy, onAction, onOpenLogs, onRefresh }) {
  const [search, setSearch] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedDomainApp, setSelectedDomainApp] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [filterStatus, setFilterStatus] = useState('all');
  const [sortKey, setSortKey] = useState('recent');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const itemsPerPage = 8;

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteStep, setDeleteStep] = useState(1);
  const [isDeleting, setIsDeleting] = useState(false);

  /* stats */
  const stats = useMemo(() => {
    const s = { total: deployments.length, healthy: 0, stopped: 0, failed: 0, deploying: 0 };
    deployments.forEach(d => { if (s[d.status] !== undefined) s[d.status]++; });
    return s;
  }, [deployments]);

  const handleRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try { await onRefresh(); }
    finally { setTimeout(() => setIsRefreshing(false), 500); }
  };

  const handleSearchChange = (val) => { setSearch(val); setCurrentPage(1); };

  /* filter + sort */
  const processed = useMemo(() => {
    let list = [...deployments];
    if (filterStatus !== 'all') list = list.filter(d => d.status === filterStatus);
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter(a =>
        (a.name && a.name.toLowerCase().includes(q)) ||
        (a.domain && a.domain.toLowerCase().includes(q)) ||
        (a.port && String(a.port).includes(q)) ||
        (a.type && a.type.toLowerCase().includes(q)) ||
        (a.branch && a.branch.toLowerCase().includes(q))
      );
    }
    list.sort((a, b) => {
      if (sortKey === 'name') return (a.name || '').localeCompare(b.name || '');
      if (sortKey === 'status') return (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
      return new Date(b.lastDeployed || 0) - new Date(a.lastDeployed || 0);
    });
    return list;
  }, [deployments, filterStatus, search, sortKey]);

  const totalPages = Math.max(1, Math.ceil(processed.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = processed.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  const handleExecuteDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await onAction(deleteTarget.id, 'delete');
      setDeleteTarget(null);
      setDeleteStep(1);
    } finally { setIsDeleting(false); }
  };

  /* status dot */
  const StatusDot = ({ status }) => {
    const colors = {
      healthy: 'bg-emerald-500',
      deploying: 'bg-sky-500',
      stopped: 'bg-rose-500',
      failed: 'bg-rose-500',
    };
    const pulse = status === 'healthy' || status === 'deploying' || status === 'failed';
    return (
      <span className="relative flex items-center justify-center w-2.5 h-2.5 shrink-0">
        {pulse && <span className={`absolute inset-0 rounded-full ${colors[status] || 'bg-slate-400'} opacity-40 animate-ping`} />}
        <span className={`relative block w-2 h-2 rounded-full ${colors[status] || 'bg-slate-400'}`} />
      </span>
    );
  };

  const statusLabel = (s) => ({ healthy: 'Running', deploying: 'Deploying', stopped: 'Stopped', failed: 'Error' }[s] || s || 'Unknown');

  return (
    <div className="flex flex-col gap-5">
      {/* ─── Header ─── */}
      <div className="-mt-3 sm:-mt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Rocket size={18} className="text-cyan-600 dark:text-cyan-400 shrink-0" />
            App Deployments & Production Pipelines
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Deploy web apps and APIs directly from Git.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {onRefresh && (
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              title="Refresh"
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

      {/* ─── Toolbar: filters + search + sort ─── */}
      {deployments.length > 0 && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2.5">
          {/* Filter tabs */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80">
            {FILTERS.map(f => {
              const count = f === 'all' ? stats.total : (stats[f] || 0);
              if (f !== 'all' && count === 0) return null;
              return (
                <button
                  key={f}
                  onClick={() => { setFilterStatus(f); setCurrentPage(1); }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                    filterStatus === f
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  {FILTER_LABELS[f]} <span className="ml-0.5 text-slate-400 dark:text-slate-500">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1" />

          {/* Search */}
          <div className="relative w-full sm:w-56">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search..."
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            {search && (
              <button onClick={() => handleSearchChange('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X size={12} />
              </button>
            )}
          </div>

          {/* Sort */}
          <div className="relative">
            <button
              onClick={() => setShowSortMenu(v => !v)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <ArrowUpDown size={12} className="text-slate-400" />
              {SORT_OPTIONS.find(o => o.key === sortKey)?.label}
            </button>
            {showSortMenu && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowSortMenu(false)} />
                <div className="absolute right-0 top-full mt-1 w-36 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg py-1 z-30">
                  {SORT_OPTIONS.map(opt => (
                    <button
                      key={opt.key}
                      onClick={() => { setSortKey(opt.key); setShowSortMenu(false); setCurrentPage(1); }}
                      className={`w-full text-left px-3 py-1.5 text-[11px] font-medium transition ${sortKey === opt.key ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ─── Empty states ─── */}
      {deployments.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-14 text-center shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto mb-4">
            <Rocket size={26} className="text-slate-400 dark:text-slate-500" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">No applications deployed</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1.5 mb-6">
            Deploy your first web app or API from Git in under 2 minutes.
          </p>
          <button
            onClick={onOpenDeploy}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20 transition"
          >
            <Plus size={16} />
            Deploy Now
          </button>
        </div>
      ) : processed.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center shadow-sm">
          <Search size={20} className="text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">No matching deployments</p>
          <button
            onClick={() => { handleSearchChange(''); setFilterStatus('all'); }}
            className="mt-3 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Clear filters
          </button>
        </div>
      ) : (
        /* ─── List ─── */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
          {/* Mobile layout */}
          <div className="lg:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
            {paginated.map((app) => {
              const isStopped = app.status === 'stopped';
              const isDeploying = app.status === 'deploying';
              const ago = timeAgo(app.lastDeployed);
              const domainList = app.domain ? String(app.domain).split(/[\s,]+/).filter(Boolean) : [];

              return (
                <div
                  key={app.id}
                  className={`px-4 py-3.5 transition-colors flex flex-col gap-3 ${
                    isStopped
                      ? 'bg-rose-50/90 dark:bg-rose-950/35 hover:bg-rose-100/75 dark:hover:bg-rose-950/50 border-l-4 border-l-rose-500'
                      : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <StatusDot status={app.status} />
                      <h4 className={`text-sm font-semibold truncate ${isStopped ? 'text-rose-900 dark:text-rose-200' : 'text-slate-900 dark:text-white'}`}>{app.name}</h4>
                      <TypeBadge type={app.type} />
                    </div>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">{ago}</span>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span className={`font-semibold ${
                      app.status === 'healthy' ? 'text-emerald-600 dark:text-emerald-400'
                        : app.status === 'failed' || isStopped ? 'text-rose-600 dark:text-rose-400'
                        : app.status === 'deploying' ? 'text-sky-600 dark:text-sky-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}>
                      {statusLabel(app.status)}
                    </span>
                    <span className="flex items-center gap-1"><GitBranch size={11} />{app.branch || 'main'}</span>
                    <span className="font-mono">:{app.port || 3000}</span>
                    {domainList[0] && (
                      <a href={`https://${domainList[0]}`} target="_blank" rel="noreferrer" className="text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 truncate">
                        {domainList[0]}
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button onClick={() => onOpenLogs(app)} className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                      <FileText size={11} /> Logs
                    </button>
                    <button onClick={() => setSelectedDomainApp(app)} className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                      <Globe size={11} /> Domains
                    </button>
                    <button onClick={() => onAction(app.id, 'redeploy')} className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                      <RotateCw size={11} className={isDeploying ? 'animate-spin text-sky-500' : ''} /> Redeploy
                    </button>
                    {isStopped ? (
                      <button onClick={() => onAction(app.id, 'restart')} className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition">
                        <Play size={11} className="fill-current" /> Start
                      </button>
                    ) : (
                      <>
                        <button onClick={() => onAction(app.id, 'restart')} className="p-1 rounded-md text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition" title="Restart"><RefreshCw size={12} /></button>
                        <button onClick={() => onAction(app.id, 'stop')} className="p-1 rounded-md text-slate-700 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition" title="Stop"><Square size={12} /></button>
                      </>
                    )}
                    <button
                      onClick={() => { setDeleteTarget(app); setDeleteStep(1); }}
                      className="p-1 rounded-md text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition ml-auto"
                      title="Delete"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop table layout */}
          <table className="hidden lg:table w-full text-left border-collapse">
            <thead style={{ clipPath: 'inset(0 round 15px 15px 0 0)' }}>
              <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[11px] font-bold text-sky-900 dark:text-sky-200 uppercase tracking-wider">
                <th className="py-3 pl-5 pr-3">Application</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Branch</th>
                <th className="py-3 px-3">Port</th>
                <th className="py-3 px-3">Domain</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {paginated.map((app, idx) => {
                const isStopped = app.status === 'stopped';
                const isDeploying = app.status === 'deploying';
                const ago = timeAgo(app.lastDeployed);
                const domainList = app.domain ? String(app.domain).split(/[\s,]+/).filter(Boolean) : [];
                const isLastRow = idx === paginated.length - 1 && totalPages <= 1;

                return (
                  <tr
                    key={app.id}
                    className={`group transition-colors ${
                      isStopped
                        ? 'bg-rose-50/90 dark:bg-rose-950/35 hover:bg-rose-100/75 dark:hover:bg-rose-950/50'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/35'
                    }`}
                  >
                    {/* Application */}
                    <td className={`py-3.5 pl-5 pr-3 align-middle ${isStopped ? 'shadow-[inset_3px_0_0_#f43f5e]' : ''} ${isLastRow ? 'rounded-bl-2xl' : ''}`}>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <StatusDot status={app.status} />
                        <div className="min-w-0">
                          <h4 className={`text-sm font-semibold truncate ${isStopped ? 'text-rose-900 dark:text-rose-200' : 'text-slate-900 dark:text-white'}`}>{app.name}</h4>
                          {ago && (
                            <p className={`text-[10px] mt-0.5 flex items-center gap-1 ${isStopped ? 'text-rose-600/80 dark:text-rose-300/70' : 'text-slate-400 dark:text-slate-500'}`}>
                              <Clock size={9} /> Deployed {ago}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Type */}
                    <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                      <TypeBadge type={app.type} />
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                      <span className={`text-[11px] font-semibold ${
                        app.status === 'healthy' ? 'text-emerald-600 dark:text-emerald-400'
                          : app.status === 'failed' || isStopped ? 'text-rose-600 dark:text-rose-400 font-bold'
                          : app.status === 'deploying' ? 'text-sky-600 dark:text-sky-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}>
                        {statusLabel(app.status)}
                      </span>
                    </td>

                    {/* Branch */}
                    <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                        <GitBranch size={11} className="text-slate-400 shrink-0" />
                        <span>{app.branch || 'main'}</span>
                      </span>
                    </td>

                    {/* Port */}
                    <td className="py-3.5 px-3 align-middle whitespace-nowrap font-mono text-xs font-medium text-slate-700 dark:text-slate-300">
                      {app.port || 3000}
                    </td>

                    {/* Domain */}
                    <td className="py-3.5 px-3 align-middle max-w-[260px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {domainList.length > 0 ? (
                          <>
                            <a
                              href={`https://${domainList[0]}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 truncate transition-colors flex items-center gap-1"
                            >
                              <span className="truncate">{domainList[0]}</span>
                              <ExternalLink size={10} className="shrink-0 opacity-0 group-hover:opacity-60 transition-opacity" />
                            </a>
                            {domainList.length > 1 && (
                              <button
                                onClick={() => setSelectedDomainApp(app)}
                                className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition shrink-0"
                              >
                                +{domainList.length - 1}
                              </button>
                            )}
                          </>
                        ) : (
                          <span className="text-xs text-slate-300 dark:text-slate-600">—</span>
                        )}
                      </div>
                    </td>

                    {/* Actions */}
                    <td className={`py-3.5 pl-3 pr-5 align-middle whitespace-nowrap text-right ${isLastRow ? 'rounded-br-2xl' : ''}`}>
                      <div className="inline-flex items-center gap-0.5 justify-end">
                        <button onClick={() => onOpenLogs(app)} title="Logs" className="p-1.5 rounded-md text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                          <FileText size={14} />
                        </button>
                        <button onClick={() => setSelectedDomainApp(app)} title="Domains" className="p-1.5 rounded-md text-slate-700 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                          <Globe size={14} />
                        </button>
                        <button onClick={() => onAction(app.id, 'redeploy')} title="Redeploy" className="p-1.5 rounded-md text-slate-700 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                          <RotateCw size={14} className={isDeploying ? 'animate-spin text-sky-500' : ''} />
                        </button>

                        {/* More dropdown */}
                        <div className="relative">
                          <button
                            onClick={() => setOpenMenuId(openMenuId === app.id ? null : app.id)}
                            className="p-1.5 rounded-md text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                          >
                            <MoreHorizontal size={14} />
                          </button>

                          {openMenuId === app.id && (
                            <>
                              <div className="fixed inset-0 z-20" onClick={() => setOpenMenuId(null)} />
                              <div className="absolute right-0 top-full mt-1 w-44 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl py-1 z-30 text-left">
                                {isStopped ? (
                                  <button
                                    onClick={() => { setOpenMenuId(null); onAction(app.id, 'restart'); }}
                                    className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition"
                                  >
                                    <Play size={12} className="fill-current" /> Start Process
                                  </button>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => { setOpenMenuId(null); onAction(app.id, 'restart'); }}
                                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                                    >
                                      <RefreshCw size={12} /> Restart
                                    </button>
                                    <button
                                      onClick={() => { setOpenMenuId(null); onAction(app.id, 'stop'); }}
                                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition"
                                    >
                                      <Square size={12} className="fill-current" /> Stop
                                    </button>
                                  </>
                                )}
                                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                <button
                                  onClick={() => { setOpenMenuId(null); setDeleteTarget(app); setDeleteStep(1); }}
                                  className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                                >
                                  <Trash2 size={12} /> Delete...
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {(safePage - 1) * itemsPerPage + 1}–{Math.min(safePage * itemsPerPage, processed.length)} of {processed.length}
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={safePage === 1}
                  className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition"
                >
                  <ChevronLeft size={14} />
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(n => (
                  <button
                    key={n}
                    onClick={() => setCurrentPage(n)}
                    className={`min-w-[28px] h-7 rounded-md text-xs font-semibold transition ${n === safePage ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={safePage === totalPages}
                  className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Domain Management Modal */}
      {selectedDomainApp && (
        <ManageDomainsModal
          app={selectedDomainApp}
          onClose={() => setSelectedDomainApp(null)}
          onUpdated={onRefresh}
        />
      )}

      {/* 2-Step Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5 animate-in fade-in duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <Trash2 size={17} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {deleteStep === 1 ? 'Delete Deployment' : 'Final Warning: Confirm Deletion'}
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
                  Are you sure you want to delete <strong className="text-slate-900 dark:text-white font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{deleteTarget.name}</strong>?
                </p>
                <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div className="leading-relaxed">
                    This will stop the active process running on port <strong>{deleteTarget.port || '3000'}</strong> and unbind linked domain routing.
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => { setDeleteTarget(null); setDeleteStep(1); }}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => setDeleteStep(2)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 shadow-sm transition"
                  >
                    Proceed to Step 2 (1/2) →
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl text-xs text-rose-800 dark:text-rose-300 leading-relaxed flex items-start gap-2.5">
                  <AlertTriangle size={18} className="shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                  <div>
                    <strong className="block font-bold text-rose-900 dark:text-rose-200 mb-1">Permanent Deletion Warning:</strong>
                    This action is immediate and cannot be recovered. Application files and Nginx reverse proxy configuration for <span className="font-mono font-bold">{deleteTarget.name}</span> will be permanently removed.
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Please click <strong>Permanently Delete</strong> below to confirm for the 2nd time:
                </p>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => setDeleteStep(1)}
                    disabled={isDeleting}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition"
                  >
                    ← Back to Step 1
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => { setDeleteTarget(null); setDeleteStep(1); }}
                      disabled={isDeleting}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                    >
                      Cancel
                    </button>
                    <button
                      disabled={isDeleting}
                      onClick={handleExecuteDelete}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-sm shadow-rose-600/30 transition disabled:opacity-50"
                    >
                      <Trash2 size={13} />
                      {isDeleting ? 'Deleting...' : 'Permanently Delete (Confirmed 2/2)'}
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
