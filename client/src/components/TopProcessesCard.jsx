import React, { useState } from 'react';
import { Cpu, ArrowRight, RefreshCw, Trash2, AlertTriangle, Skull } from 'lucide-react';

export default function TopProcessesCard({ processes, onKillProcess, onNavigateProcesses, onRefresh }) {
  const [sortBy, setSortBy] = useState('cpu'); // 'cpu' | 'mem'
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [killTarget, setKillTarget] = useState(null);
  const [isKilling, setIsKilling] = useState(false);
  const [killError, setKillError] = useState('');

  const procs = Array.isArray(processes) ? processes : [];

  const sorted = [...procs].sort((a, b) => {
    const valA = parseFloat(sortBy === 'cpu' ? a.cpu : a.mem) || 0;
    const valB = parseFloat(sortBy === 'cpu' ? b.cpu : b.mem) || 0;
    return valB - valA;
  }).slice(0, 5);

  const formatCommand = (cmd, args) => {
    if (!cmd && !args) return 'unknown';
    const base = cmd || args.split(' ')[0] || '';
    return base.split('/').pop();
  };

  const getBarWidth = (val) => {
    const num = parseFloat(val) || 0;
    if (num <= 0) return 0;
    if (num <= 5) return Math.min(90, Math.max(4, num * 18));
    return Math.min(100, 90 + ((num - 5) / 95) * 10);
  };

  const handleRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const handleConfirmKill = async () => {
    if (!killTarget || isKilling) return;
    setIsKilling(true);
    setKillError('');
    try {
      await onKillProcess(killTarget.pid);
      setKillTarget(null);
    } catch (err) {
      setKillError(err?.message || `Failed to terminate PID ${killTarget.pid}`);
    } finally {
      setIsKilling(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col gap-4 h-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
            <Cpu size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight truncate">
                Top Resource-Heavy Processes
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0">
                Top 5 Active
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Highest CPU cycles &amp; physical RAM workloads
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex bg-slate-100 dark:bg-slate-800/90 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700/80">
            <button
              onClick={() => setSortBy('cpu')}
              className={`px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap transition-all ${
                sortBy === 'cpu'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              By CPU
            </button>
            <button
              onClick={() => setSortBy('mem')}
              className={`px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap transition-all ${
                sortBy === 'mem'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              By RAM
            </button>
          </div>

          {onRefresh && (
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              title="Refresh process list"
              className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <RefreshCw size={13} className={isRefreshing ? 'animate-spin text-indigo-500' : ''} />
            </button>
          )}

          <button
            onClick={onNavigateProcesses}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <span>View All ({procs.length})</span>
            <ArrowRight size={12} />
          </button>
        </div>
      </div>

      {/* Table */}
      {sorted.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Gathering process data from VPS...
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800/80">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[10px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold whitespace-nowrap">
                <th className="py-2.5 px-3">#</th>
                <th className="py-2.5 px-3">Process</th>
                <th className="py-2.5 px-2.5">PID</th>
                <th className="py-2.5 px-2.5">User</th>
                <th className="py-2.5 px-2.5">CPU</th>
                <th className="py-2.5 px-2.5">RAM</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {sorted.map((p, idx) => {
                const cpuVal = parseFloat(p.cpu) || 0;
                const memVal = parseFloat(p.mem) || 0;
                const cmdName = formatCommand(p.command, p.args);
                const isHigh = cpuVal >= 50 || memVal >= 50;

                return (
                  <tr
                    key={p.pid}
                    className={`transition-colors ${
                      isHigh
                        ? 'bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/35'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono text-slate-400 dark:text-slate-500 font-bold text-[11px] whitespace-nowrap">
                      #{idx + 1}
                    </td>

                    <td className="py-2.5 px-3 max-w-[165px]">
                      <div className="font-bold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isHigh ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                        <span className="truncate" title={p.args || p.command}>{cmdName}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate font-mono mt-0.5" title={p.args || p.command}>
                        {p.args || p.command}
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 font-mono font-bold text-sky-600 dark:text-sky-400 text-xs whitespace-nowrap">
                      {p.pid}
                    </td>

                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-mono">
                        {p.user}
                      </span>
                    </td>

                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div className="w-11 sm:w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${cpuVal >= 70 ? 'bg-rose-500' : 'bg-indigo-500 dark:bg-indigo-400'}`}
                            style={{ width: `${getBarWidth(cpuVal)}%` }}
                          />
                        </div>
                        <span className={`font-mono text-[11px] font-bold min-w-[34px] ${cpuVal >= 70 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-white'}`}>
                          {p.cpu}%
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div className="w-11 sm:w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${memVal >= 70 ? 'bg-rose-500' : 'bg-cyan-500 dark:bg-cyan-400'}`}
                            style={{ width: `${getBarWidth(memVal)}%` }}
                          />
                        </div>
                        <span className={`font-mono text-[11px] font-bold min-w-[34px] ${memVal >= 70 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-white'}`}>
                          {p.mem}%
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => setKillTarget({ ...p, cmdName })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/80 transition-colors"
                        title={`Kill process ${p.pid}`}
                      >
                        <Trash2 size={11} />
                        <span>Kill</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Kill Process Confirmation Modal */}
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
              <div><span className="text-slate-400">Command:</span> <strong className="text-slate-900 dark:text-white">{killTarget.cmdName}</strong></div>
              <div><span className="text-slate-400">User:</span> <span className="text-slate-700 dark:text-slate-300">{killTarget.user}</span> • <span className="text-slate-400">CPU:</span> {killTarget.cpu}% • <span className="text-slate-400">MEM:</span> {killTarget.mem}%</div>
            </div>

            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5 leading-relaxed">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>Terminating a live runtime or database daemon may interrupt active requests.</span>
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
    </div>
  );
}
