import React, { useState, useMemo, useEffect } from 'react';
import {
  Cpu,
  Shield,
  RefreshCw,
  Play,
  Square,
  RotateCw,
  Search,
  X,
  ArrowUpDown,
  AlertTriangle,
  Skull,
  Terminal,
  Activity,
  MemoryStick,
  ServerCog,
  Loader2,
  Lock
} from 'lucide-react';
import PaginationBar from './PaginationBar';

const SORT_OPTIONS = [
  { key: 'cpu', label: 'CPU %' },
  { key: 'mem', label: 'Memory %' },
  { key: 'pid', label: 'PID' },
  { key: 'command', label: 'Name (A-Z)' }
];

const CRITICAL_SERVICES = new Set(['ssh', 'sshd', 'ufw']);

function formatRss(rssKb) {
  const kb = Number(rssKb);
  if (!Number.isFinite(kb) || kb <= 0) return null;
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(1)} GB`;
  if (kb >= 1024) return `${Math.round(kb / 1024)} MB`;
  return `${kb} KB`;
}

function getProcessStateBadge(stat) {
  if (!stat) return null;
  const code = String(stat).trim()[0]?.toUpperCase();
  switch (code) {
    case 'R':
      return { label: 'Running', cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60' };
    case 'Z':
      return { label: 'Zombie', cls: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60' };
    case 'T':
      return { label: 'Stopped', cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60' };
    case 'D':
      return { label: 'Disk I/O', cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60' };
    default:
      return { label: 'Sleeping', cls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700' };
  }
}

export default function ProcessesView({
  processes = [],
  services = [],
  onKillProcess,
  onServiceAction,
  onRefresh,
  onOpenTerminalWithCmd
}) {
  const [activeSubTab, setActiveSubTab] = useState('processes'); // 'processes' | 'services'
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('cpu');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);

  // Service filters
  const [serviceScope, setServiceScope] = useState('stack'); // 'stack' | 'all'
  const [serviceStatusFilter, setServiceStatusFilter] = useState('all'); // 'all' | 'active' | 'stopped'

  // Action states & modals
  const [killTarget, setKillTarget] = useState(null);
  const [isKilling, setIsKilling] = useState(false);
  const [killError, setKillError] = useState('');

  const [busyService, setBusyService] = useState(null); // { name, action }
  const [confirmCriticalSvc, setConfirmCriticalSvc] = useState(null); // { name, action }
  const [actionError, setActionError] = useState('');

  const safeProcs = Array.isArray(processes) ? processes : [];
  const safeServices = Array.isArray(services) ? services : [];

  const [procsPerPage, setProcsPerPage] = useState(15);
  const [servicesPerPage, setServicesPerPage] = useState(15);

  const handleRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setTimeout(() => setIsRefreshing(false), 400);
    }
  };

  // Auto-refresh every 5s when enabled and no confirmation modal is open
  useEffect(() => {
    if (!autoRefresh || !onRefresh || killTarget || confirmCriticalSvc) return undefined;
    const timer = setInterval(() => {
      onRefresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [autoRefresh, onRefresh, killTarget, confirmCriticalSvc]);

  const handleSwitchTab = (tab) => {
    setActiveSubTab(tab);
    setCurrentPage(1);
    setActionError('');
  };

  const handleSearchChange = (val) => {
    setSearch(val);
    setCurrentPage(1);
  };

  const filteredProcs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = safeProcs.filter(p =>
      !q ||
      (p.command && p.command.toLowerCase().includes(q)) ||
      (p.pid && String(p.pid).includes(q)) ||
      (p.user && p.user.toLowerCase().includes(q)) ||
      (p.args && p.args.toLowerCase().includes(q))
    );
    return [...list].sort((a, b) => {
      if (sortKey === 'mem') return (parseFloat(b.mem) || 0) - (parseFloat(a.mem) || 0);
      if (sortKey === 'pid') return (parseInt(a.pid, 10) || 0) - (parseInt(b.pid, 10) || 0);
      if (sortKey === 'command') return String(a.command || '').localeCompare(String(b.command || ''));
      return (parseFloat(b.cpu) || 0) - (parseFloat(a.cpu) || 0);
    });
  }, [safeProcs, search, sortKey]);

  const hasSystemUnits = useMemo(
    () => safeServices.some(s => s.category === 'system'),
    [safeServices]
  );

  const scopedServices = useMemo(() => {
    if (!hasSystemUnits || serviceScope === 'all') return safeServices;
    const stackOnly = safeServices.filter(s => s.category !== 'system');
    return stackOnly.length > 0 ? stackOnly : safeServices;
  }, [safeServices, hasSystemUnits, serviceScope]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedServices.filter(svc => {
      if (serviceStatusFilter === 'active' && svc.status !== 'active') return false;
      if (serviceStatusFilter === 'stopped' && svc.status === 'active') return false;
      if (!q) return true;
      return (
        (svc.name && svc.name.toLowerCase().includes(q)) ||
        (svc.status && svc.status.toLowerCase().includes(q)) ||
        (svc.subState && svc.subState.toLowerCase().includes(q)) ||
        (svc.description && svc.description.toLowerCase().includes(q))
      );
    });
  }, [scopedServices, search, serviceStatusFilter]);

  const procTotalPages = Math.max(1, Math.ceil(filteredProcs.length / procsPerPage));
  const safeProcPage = Math.min(currentPage, procTotalPages);
  const paginatedProcs = filteredProcs.slice((safeProcPage - 1) * procsPerPage, safeProcPage * procsPerPage);

  const svcTotalPages = Math.max(1, Math.ceil(filteredServices.length / servicesPerPage));
  const safeSvcPage = Math.min(currentPage, svcTotalPages);
  const paginatedServices = filteredServices.slice((safeSvcPage - 1) * servicesPerPage, safeSvcPage * servicesPerPage);

  // Summary KPIs
  const activeServicesCount = useMemo(
    () => scopedServices.filter(s => s.status === 'active').length,
    [scopedServices]
  );
  const inactiveServicesCount = useMemo(
    () => scopedServices.filter(s => s.status !== 'active').length,
    [scopedServices]
  );
  const topCpuProc = useMemo(() => {
    if (safeProcs.length === 0) return null;
    return [...safeProcs].sort((a, b) => (parseFloat(b.cpu) || 0) - (parseFloat(a.cpu) || 0))[0];
  }, [safeProcs]);
  const topMemProc = useMemo(() => {
    if (safeProcs.length === 0) return null;
    return [...safeProcs].sort((a, b) => (parseFloat(b.mem) || 0) - (parseFloat(a.mem) || 0))[0];
  }, [safeProcs]);

  const getBarWidth = (val) => {
    const num = parseFloat(val) || 0;
    if (num <= 0) return 0;
    return Math.min(100, Math.max(4, num));
  };

  const handleConfirmKill = async () => {
    if (!killTarget || isKilling) return;
    setIsKilling(true);
    setKillError('');
    setActionError('');
    try {
      await onKillProcess(killTarget.pid);
      setKillTarget(null);
    } catch (err) {
      const msg = err?.message || `Failed to terminate PID ${killTarget.pid}`;
      setKillError(msg);
      setActionError(msg);
    } finally {
      setIsKilling(false);
    }
  };

  const executeServiceAction = async (name, action) => {
    if (!onServiceAction || busyService) return;
    setBusyService({ name, action });
    setActionError('');
    try {
      await onServiceAction(name, action);
    } catch (err) {
      setActionError(err?.message || `Failed to ${action} ${name}.service`);
    } finally {
      setBusyService(null);
    }
  };

  const handleServiceButtonClick = (name, action) => {
    if (action === 'stop' && CRITICAL_SERVICES.has(name.toLowerCase())) {
      setConfirmCriticalSvc({ name, action });
      return;
    }
    executeServiceAction(name, action);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Compact SaaS Header */}
      <div className="-mt-3 sm:-mt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Cpu size={18} className="text-amber-500 shrink-0" />
            System Processes &amp; Background Services
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Inspect live OS processes, terminate runaway tasks, and control systemd daemons in real time.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAutoRefresh(v => !v)}
            title={autoRefresh ? 'Pause 5s live auto-refresh' : 'Enable 5s live auto-refresh'}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all shadow-sm ${
              autoRefresh
                ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${autoRefresh ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
            <span>{autoRefresh ? 'Live 5s' : 'Paused'}</span>
          </button>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            title="Refresh processes and services now"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-all disabled:opacity-50"
          >
            <RefreshCw size={13} className={isRefreshing ? 'animate-spin text-indigo-500' : 'text-slate-500 dark:text-slate-400'} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. Summary Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Active Processes
            </div>
            <div className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {safeProcs.length} <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">tracked</span>
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <Activity size={17} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Top CPU Consumer
            </div>
            <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-1 truncate">
              {topCpuProc ? (
                <>
                  <span>{topCpuProc.command}</span>{' '}
                  <span className="font-mono text-xs text-amber-600 dark:text-amber-400">({topCpuProc.cpu}%)</span>
                </>
              ) : '—'}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
            <Cpu size={17} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Top RAM Consumer
            </div>
            <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-1 truncate">
              {topMemProc ? (
                <>
                  <span>{topMemProc.command}</span>{' '}
                  <span className="font-mono text-xs text-cyan-600 dark:text-cyan-400">
                    ({topMemProc.mem}%{formatRss(topMemProc.rssKb) ? ` • ${formatRss(topMemProc.rssKb)}` : ''})
                  </span>
                </>
              ) : '—'}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-600 dark:text-cyan-400 shrink-0">
            <MemoryStick size={17} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Systemd Daemons
            </div>
            <div className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {activeServicesCount} / {scopedServices.length}{' '}
              <span className={`text-xs font-semibold ${inactiveServicesCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                active
              </span>
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <ServerCog size={17} />
          </div>
        </div>
      </div>

      {/* Action Error Alert Banner */}
      {actionError && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80 text-xs text-rose-800 dark:text-rose-200">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={15} className="text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="font-medium truncate">{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError('')}
            className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-200 shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 3. Toolbar: Sub-tabs + Scope/Status Filters + Search + Sort */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex bg-slate-100 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80">
            <button
              type="button"
              onClick={() => handleSwitchTab('processes')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeSubTab === 'processes'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Cpu size={13} />
              <span>Active Processes ({safeProcs.length})</span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTab('services')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeSubTab === 'services'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Shield size={13} />
              <span>System Services ({scopedServices.length})</span>
              {inactiveServicesCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  {inactiveServicesCount} stopped
                </span>
              )}
            </button>
          </div>

          {activeSubTab === 'services' && hasSystemUnits && (
            <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80">
              <button
                type="button"
                onClick={() => { setServiceScope('stack'); setCurrentPage(1); }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  serviceScope === 'stack'
                    ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                Stack Daemons
              </button>
              <button
                type="button"
                onClick={() => { setServiceScope('all'); setCurrentPage(1); }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  serviceScope === 'all'
                    ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                All Units ({safeServices.length})
              </button>
            </div>
          )}

          {activeSubTab === 'services' && (
            <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80">
              {[
                { key: 'all', label: 'All' },
                { key: 'active', label: `Active (${activeServicesCount})` },
                { key: 'stopped', label: `Stopped (${inactiveServicesCount})` }
              ].map(opt => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => { setServiceStatusFilter(opt.key); setCurrentPage(1); }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    serviceStatusFilter === opt.key
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={activeSubTab === 'processes' ? 'Filter by PID, user, command...' : 'Filter system services...'}
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-2xs"
            />
            {search && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                title="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {activeSubTab === 'processes' && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSortMenu(v => !v)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs transition"
              >
                <ArrowUpDown size={12} className="text-slate-400" />
                <span>{SORT_OPTIONS.find(o => o.key === sortKey)?.label}</span>
              </button>
              {showSortMenu && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setShowSortMenu(false)} />
                  <div className="absolute right-0 top-full mt-1 w-36 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg py-1 z-30">
                    {SORT_OPTIONS.map(opt => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => { setSortKey(opt.key); setShowSortMenu(false); setCurrentPage(1); }}
                        className={`w-full text-left px-3 py-1.5 text-[11px] font-medium transition ${
                          sortKey === opt.key
                            ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4. Active Tab Content */}
      {activeSubTab === 'processes' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-x-auto">
            {filteredProcs.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center justify-center">
                <Cpu size={24} className="text-slate-400 mb-2" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  {search ? `No processes matching "${search}"` : 'No running process telemetry available.'}
                </p>
                {search && (
                  <button
                    type="button"
                    onClick={() => handleSearchChange('')}
                    className="mt-2 text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[10px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold whitespace-nowrap">
                    <th className="py-2.5 px-4">PID</th>
                    <th className="py-2.5 px-4">Process</th>
                    <th className="py-2.5 px-4">User</th>
                    <th className="py-2.5 px-4">CPU %</th>
                    <th className="py-2.5 px-4">Memory</th>
                    <th className="py-2.5 px-4">Runtime</th>
                    <th className="py-2.5 px-4">Command Line</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {paginatedProcs.map((p) => {
                    const cpuVal = parseFloat(p.cpu) || 0;
                    const memVal = parseFloat(p.mem) || 0;
                    const rssLabel = formatRss(p.rssKb);
                    const stateBadge = getProcessStateBadge(p.stat);
                    const isPidOne = String(p.pid) === '1';

                    return (
                      <tr key={p.pid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-2.5 px-4 font-mono font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                          {p.pid}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              {p.command}
                            </span>
                            {stateBadge && (
                              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${stateBadge.cls}`}>
                                {stateBadge.label}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700/70">
                            {p.user}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <div className="w-14 sm:w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  cpuVal >= 75
                                    ? 'bg-rose-500'
                                    : cpuVal >= 35
                                      ? 'bg-amber-500'
                                      : 'bg-indigo-500 dark:bg-indigo-400'
                                }`}
                                style={{ width: `${getBarWidth(cpuVal)}%` }}
                              />
                            </div>
                            <span className={`font-mono text-xs font-bold min-w-[42px] ${
                              cpuVal >= 75 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-white'
                            }`}>
                              {p.cpu}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <div className="w-14 sm:w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
                              <div
                                className="h-full rounded-full bg-cyan-500 dark:bg-cyan-400 transition-all duration-300"
                                style={{ width: `${getBarWidth(memVal)}%` }}
                              />
                            </div>
                            <span className="font-mono text-xs font-bold text-slate-800 dark:text-white">
                              {p.mem}%
                              {rssLabel && (
                                <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 ml-1">
                                  ({rssLabel})
                                </span>
                              )}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {p.etime || '—'}
                        </td>
                        <td
                          className="py-2.5 px-4 max-w-[260px] truncate text-slate-500 dark:text-slate-400 font-mono"
                          title={p.args || p.command}
                        >
                          {p.args || p.command}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {isPidOne ? (
                            <span
                              title="PID 1 (init/systemd) is protected and cannot be terminated"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 cursor-not-allowed"
                            >
                              <Lock size={11} />
                              Protected
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => { setKillError(''); setKillTarget(p); }}
                              className="px-2.5 py-1 rounded-md text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors"
                            >
                              Kill
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <PaginationBar
            totalItems={filteredProcs.length}
            currentPage={safeProcPage}
            itemsPerPage={procsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={setProcsPerPage}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filteredServices.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-12 text-center text-xs text-slate-500 dark:text-slate-400 shadow-sm">
              <Shield size={24} className="text-slate-400 mx-auto mb-2" />
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                {search ? `No services matching "${search}"` : 'No system services match the selected filter.'}
              </p>
              {(search || serviceStatusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => { handleSearchChange(''); setServiceStatusFilter('all'); }}
                  className="mt-2 text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {paginatedServices.map((svc) => {
                const isActive = svc.status === 'active';
                const isFailed = svc.status === 'failed';
                const isBusy = busyService?.name === svc.name;

                return (
                  <div
                    key={svc.name}
                    className={`rounded-2xl p-4 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3.5 border ${
                      isActive
                        ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                        : 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-900/50 border-l-4 border-l-rose-500'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex justify-between items-center gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${isActive ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                          <h4 className={`text-sm font-bold truncate ${isActive ? 'text-slate-900 dark:text-white' : 'text-rose-900 dark:text-rose-200'}`}>
                            {svc.name}.service
                          </h4>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 uppercase ${
                          isActive
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                            : isFailed
                              ? 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                              : 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
                        }`}>
                          {svc.subState ? `${svc.status} (${svc.subState})` : svc.status}
                        </span>
                      </div>

                      {(svc.description || svc.enabled) && (
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <p className="truncate" title={svc.description}>
                            {svc.description || 'Systemd unit service'}
                          </p>
                          {svc.enabled && (
                            <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/70 dark:border-slate-700/70">
                              {svc.enabled}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      {isActive ? (
                        <button
                          type="button"
                          disabled={!!busyService}
                          onClick={() => handleServiceButtonClick(svc.name, 'stop')}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors disabled:opacity-50"
                        >
                          {isBusy && busyService.action === 'stop' ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Square size={12} className="text-rose-500 fill-current" />
                          )}
                          <span>{isBusy && busyService.action === 'stop' ? 'Stopping...' : 'Stop'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!!busyService}
                          onClick={() => handleServiceButtonClick(svc.name, 'start')}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors disabled:opacity-50"
                        >
                          {isBusy && busyService.action === 'start' ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Play size={12} className="text-emerald-500 fill-current" />
                          )}
                          <span>{isBusy && busyService.action === 'start' ? 'Starting...' : 'Start'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={!!busyService}
                        onClick={() => handleServiceButtonClick(svc.name, 'restart')}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700/80 transition-colors disabled:opacity-50"
                      >
                        <RotateCw size={12} className={`text-slate-600 dark:text-slate-300 ${isBusy && busyService.action === 'restart' ? 'animate-spin' : ''}`} />
                        <span>{isBusy && busyService.action === 'restart' ? 'Restarting...' : 'Restart'}</span>
                      </button>

                      {onOpenTerminalWithCmd && (
                        <button
                          type="button"
                          title={`Inspect journalctl logs for ${svc.name}.service`}
                          onClick={() => onOpenTerminalWithCmd(`sudo journalctl -u ${svc.name}.service -n 80 --no-pager`)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0"
                        >
                          <Terminal size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {filteredServices.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
              <PaginationBar
                totalItems={filteredServices.length}
                currentPage={safeSvcPage}
                itemsPerPage={servicesPerPage}
                onPageChange={setCurrentPage}
                onItemsPerPageChange={setServicesPerPage}
              />
            </div>
          )}
        </div>
      )}

      {/* 5. Kill Process Confirmation Modal */}
      {killTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 flex items-center justify-center text-rose-600 dark:text-rose-400">
                <Skull size={17} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Terminate Process PID {killTarget.pid}?
                </h3>
                <span className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                  Sends SIGKILL (-9) immediately
                </span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono space-y-1">
              <div><span className="text-slate-400">Command:</span> <strong className="text-slate-900 dark:text-white">{killTarget.command}</strong></div>
              <div><span className="text-slate-400">User:</span> <span className="text-slate-700 dark:text-slate-300">{killTarget.user}</span> • <span className="text-slate-400">CPU:</span> {killTarget.cpu}% • <span className="text-slate-400">MEM:</span> {killTarget.mem}%</div>
              <div className="truncate text-slate-500 dark:text-slate-400 text-[11px]">{killTarget.args || killTarget.command}</div>
            </div>

            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5 leading-relaxed">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>Killing a system or database process may cause unsaved data loss or service downtime.</span>
            </div>

            {killError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
                {killError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => { setKillTarget(null); setKillError(''); }}
                disabled={isKilling}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmKill}
                disabled={isKilling}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-sm transition disabled:opacity-50"
              >
                <Skull size={13} />
                <span>{isKilling ? 'Terminating...' : `Kill PID ${killTarget.pid}`}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Critical Service Stop Confirmation Modal */}
      {confirmCriticalSvc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <AlertTriangle size={17} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Stop critical daemon {confirmCriticalSvc.name}.service?
                </h3>
                <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                  May interrupt remote access or network security
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Stopping <strong>{confirmCriticalSvc.name}.service</strong> can immediately disconnect active SSH control-plane sessions or disable host firewall filtering.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmCriticalSvc(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmCriticalSvc;
                  setConfirmCriticalSvc(null);
                  executeServiceAction(target.name, target.action);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-sm transition"
              >
                <Square size={12} className="fill-current" />
                <span>Stop {confirmCriticalSvc.name}.service</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
