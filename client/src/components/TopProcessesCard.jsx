import React, { useState } from 'react';
import { Activity, Cpu, Database, ArrowRight, RefreshCw, Trash2, Terminal } from 'lucide-react';

export default function TopProcessesCard({ processes, onKillProcess, onNavigateProcesses, onRefresh, onOpenTerminalWithCmd }) {
  const [sortBy, setSortBy] = useState('cpu'); // 'cpu' or 'mem'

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

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col gap-4">
      {/* Card Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shadow-xs">
            <Cpu size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                Top Resource-Heavy Processes
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                Top 5 Active
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Instant diagnosis of workloads consuming high CPU cycles and physical memory
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-2">
          <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
            <button
              onClick={() => setSortBy('cpu')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                sortBy === 'cpu'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              By CPU
            </button>
            <button
              onClick={() => setSortBy('mem')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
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
              onClick={onRefresh}
              title="Refresh process list"
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
            >
              <RefreshCw size={13} />
            </button>
          )}

          <button
            onClick={onNavigateProcesses}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/80 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors shadow-xs"
          >
            <span>View All ({procs.length})</span>
            <ArrowRight size={13} />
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
              <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[10px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold">
                <th className="py-2.5 px-3.5">Rank</th>
                <th className="py-2.5 px-3.5">Process / Binary</th>
                <th className="py-2.5 px-3.5">PID</th>
                <th className="py-2.5 px-3.5">User</th>
                <th className="py-2.5 px-3.5">CPU Load</th>
                <th className="py-2.5 px-3.5">Memory</th>
                <th className="py-2.5 px-3.5 text-right">Quick Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {sorted.map((p, idx) => {
                const cpuVal = parseFloat(p.cpu) || 0;
                const memVal = parseFloat(p.mem) || 0;
                const cmdName = formatCommand(p.command, p.args);

                return (
                  <tr key={p.pid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 px-3.5 font-mono text-slate-400 dark:text-slate-500 font-bold text-[11px]">
                      #{idx + 1}
                    </td>

                    <td className="py-2.5 px-3.5 max-w-[240px]">
                      <div className="font-bold text-slate-800 dark:text-slate-200 truncate flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-600" />
                        <span title={p.args || p.command}>{cmdName}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate font-mono mt-0.5" title={p.args || p.command}>
                        {p.args || p.command}
                      </div>
                    </td>

                    <td className="py-2.5 px-3.5 font-mono font-bold text-sky-600 dark:text-sky-400 text-xs">
                      {p.pid}
                    </td>

                    <td className="py-2.5 px-3.5 text-slate-600 dark:text-slate-400 font-medium text-xs">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono">
                        {p.user}
                      </span>
                    </td>

                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-14 sm:w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
                          <div 
                            className="h-full rounded-full bg-indigo-500 dark:bg-indigo-400 transition-all duration-300"
                            style={{ width: `${getBarWidth(cpuVal)}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-800 dark:text-white min-w-[38px]">
                          {p.cpu}%
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-14 sm:w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
                          <div 
                            className="h-full rounded-full bg-cyan-500 dark:bg-cyan-400 transition-all duration-300"
                            style={{ width: `${getBarWidth(memVal)}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-800 dark:text-white min-w-[38px]">
                          {p.mem}%
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-3.5 text-right">
                      <button
                        onClick={() => {
                          if (window.confirm(`Are you sure you want to terminate PID ${p.pid} (${cmdName})?`)) {
                            onKillProcess(p.pid);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-200/80 dark:border-rose-800/80 transition-colors"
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
    </div>
  );
}
