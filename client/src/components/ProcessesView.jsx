import React, { useState, useMemo } from 'react';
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
  Skull
} from 'lucide-react';
import PaginationBar from './PaginationBar';

const SORT_OPTIONS = [
  { key: 'cpu', label: 'CPU %' },
  { key: 'mem', label: 'Memory %' },
  { key: 'pid', label: 'PID' },
];

export default function ProcessesView({ processes = [], services = [], onKillProcess, onServiceAction, onRefresh }) {
  const [activeSubTab, setActiveSubTab] = useState('processes'); // 'processes' | 'services'
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('cpu');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  // In-app Kill Process confirmation modal (replaces window.confirm)
  const [killTarget, setKillTarget] = useState(null);
  const [isKilling, setIsKilling] = useState(false);

  const procsPerPage = 8;
  const servicesPerPage = 9;

  const handleRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const handleSwitchTab = (tab) => {
    setActiveSubTab(tab);
    setCurrentPage(1);
  };

  const handleSearchChange = (val) => {
    setSearch(val);
    setCurrentPage(1);
  };

  const filteredProcs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (processes || []).filter(p =>
      !q ||
      (p.command && p.command.toLowerCase().includes(q)) ||
      (p.pid && String(p.pid).includes(q)) ||
      (p.user && p.user.toLowerCase().includes(q)) ||
      (p.args && p.args.toLowerCase().includes(q))
    );
    return [...list].sort((a, b) => {
      if (sortKey === 'mem') return (parseFloat(b.mem) || 0) - (parseFloat(a.mem) || 0);
      if (sortKey === 'pid') return (parseInt(a.pid, 10) || 0) - (parseInt(b.pid, 10) || 0);
      return (parseFloat(b.cpu) || 0) - (parseFloat(a.cpu) || 0);
    });
  }, [processes, search, sortKey]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (services || []).filter(svc =>
      !q ||
      (svc.name && svc.name.toLowerCase().includes(q)) ||
      (svc.status && svc.status.toLowerCase().includes(q))
    );
  }, [services, search]);

  const procTotalPages = Math.max(1, Math.ceil(filteredProcs.length / procsPerPage));
  const safeProcPage = Math.min(currentPage, procTotalPages);
  const paginatedProcs = filteredProcs.slice((safeProcPage - 1) * procsPerPage, safeProcPage * procsPerPage);

  const svcTotalPages = Math.max(1, Math.ceil(filteredServices.length / servicesPerPage));
  const safeSvcPage = Math.min(currentPage, svcTotalPages);
  const paginatedServices = filteredServices.slice((safeSvcPage - 1) * servicesPerPage, safeSvcPage * servicesPerPage);

  const inactiveServicesCount = useMemo(
    () => (services || []).filter(s => s.status !== 'active').length,
    [services]
  );

  const getBarWidth = (val) => {
    const num = parseFloat(val) || 0;
    if (num <= 0) return 0;
    if (num <= 5) return Math.min(90, Math.max(4, num * 18));
    return Math.min(100, 90 + ((num - 5) / 95) * 10);
  };

  const handleConfirmKill = async () => {
    if (!killTarget || isKilling) return;
    setIsKilling(true);
    try {
      await onKillProcess(killTarget.pid);
      setKillTarget(null);
    } finally {
      setIsKilling(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Compact SaaS Header */}
      <div className="-mt-3 sm:-mt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Cpu size={18} className="text-amber-500 shrink-0" />
            System Processes & Background Services
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Inspect resource-heavy processes, terminate hanging tasks, and manage systemctl services directly.
          </p>
        </div>

        <button
          onClick={handleRefresh}
          disabled={isRefreshing}
          title="Refresh processes and services"
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-all disabled:opacity-50 shrink-0"
        >
          <RefreshCw size={13} className={isRefreshing ? 'animate-spin text-indigo-500' : 'text-slate-500 dark:text-slate-400'} />
          <span>Refresh</span>
        </button>
      </div>

      {/* 2. Toolbar: Sub-tabs + Search + Sort */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 flex-wrap">
        <div className="flex bg-slate-100 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80">
          <button
            onClick={() => handleSwitchTab('processes')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeSubTab === 'processes'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Cpu size={13} />
            <span>Active Processes ({processes?.length || 0})</span>
          </button>

          <button
            onClick={() => handleSwitchTab('services')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeSubTab === 'services'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Shield size={13} />
            <span>System Services ({services?.length || 0})</span>
            {inactiveServicesCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                {inactiveServicesCount} stopped
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-60">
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
                onClick={() => setShowSortMenu(v => !v)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs transition"
              >
                <ArrowUpDown size={12} className="text-slate-400" />
                <span>{SORT_OPTIONS.find(o => o.key === sortKey)?.label}</span>
              </button>
              {showSortMenu && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setShowSortMenu(false)} />
                  <div className="absolute right-0 top-full mt-1 w-32 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg py-1 z-30">
                    {SORT_OPTIONS.map(opt => (
                      <button
                        key={opt.key}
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

      {/* 3. Active Tab Content */}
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
                    <th className="py-2.5 px-4">User</th>
                    <th className="py-2.5 px-4">CPU %</th>
                    <th className="py-2.5 px-4">Memory %</th>
                    <th className="py-2.5 px-4">Command</th>
                    <th className="py-2.5 px-4">Full Arguments</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {paginatedProcs.map((p) => (
                    <tr key={p.pid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-4 font-mono font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">{p.pid}</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">{p.user}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div className="w-14 sm:w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
                            <div
                              className="h-full rounded-full bg-indigo-500 dark:bg-indigo-400 transition-all duration-300"
                              style={{ width: `${getBarWidth(p.cpu)}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs font-bold text-slate-800 dark:text-white min-w-[38px]">
                            {p.cpu}%
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div className="w-14 sm:w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
                            <div
                              className="h-full rounded-full bg-cyan-500 dark:bg-cyan-400 transition-all duration-300"
                              style={{ width: `${getBarWidth(p.mem)}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs font-bold text-slate-800 dark:text-white min-w-[38px]">
                            {p.mem}%
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">{p.command}</td>
                      <td className="py-2.5 px-4 max-w-[260px] truncate text-slate-500 dark:text-slate-400 font-mono">
                        {p.args || p.command}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => setKillTarget(p)}
                          className="px-2.5 py-1 rounded-md text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors"
                        >
                          Kill
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <PaginationBar
            totalItems={filteredProcs.length}
            currentPage={safeProcPage}
            itemsPerPage={procsPerPage}
            onPageChange={setCurrentPage}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filteredServices.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-12 text-center text-xs text-slate-500 dark:text-slate-400 shadow-sm">
              <Shield size={24} className="text-slate-400 mx-auto mb-2" />
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                {search ? `No services matching "${search}"` : 'No system services detected.'}
              </p>
              {search && (
                <button
                  onClick={() => handleSearchChange('')}
                  className="mt-2 text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                >
                  Clear search
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {paginatedServices.map((svc) => {
                const isActive = svc.status === 'active';
                return (
                  <div
                    key={svc.name}
                    className={`rounded-2xl p-4 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3.5 border ${
                      isActive
                        ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                        : 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-900/50 border-l-4 border-l-rose-500'
                    }`}
                  >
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
                          : 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
                      }`}>
                        {svc.status}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      {isActive ? (
                        <button
                          onClick={() => onServiceAction(svc.name, 'stop')}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors"
                        >
                          <Square size={12} className="text-rose-500 fill-current" />
                          <span>Stop</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => onServiceAction(svc.name, 'start')}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
                        >
                          <Play size={12} className="text-emerald-500 fill-current" />
                          <span>Start</span>
                        </button>
                      )}

                      <button
                        onClick={() => onServiceAction(svc.name, 'restart')}
                        className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700/80 transition-colors"
                      >
                        <RotateCw size={12} className="text-slate-600 dark:text-slate-300" />
                        <span>Restart</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {svcTotalPages > 1 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
              <PaginationBar
                totalItems={filteredServices.length}
                currentPage={safeSvcPage}
                itemsPerPage={servicesPerPage}
                onPageChange={setCurrentPage}
              />
            </div>
          )}
        </div>
      )}

      {/* 4. Kill Process Confirmation Modal */}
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

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setKillTarget(null)}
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
    </div>
  );
}
