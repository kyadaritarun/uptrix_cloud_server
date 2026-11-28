import React, { useState } from 'react';
import { Cpu, Shield, RefreshCw, Play, Square, RotateCw } from 'lucide-react';

export default function ProcessesView({ processes, services, onKillProcess, onServiceAction, onRefresh }) {
  const [activeSubTab, setActiveSubTab] = useState('processes'); // 'processes' or 'services'
  const [search, setSearch] = useState('');

  const filteredProcs = (processes || []).filter(p =>
    p.command.toLowerCase().includes(search.toLowerCase()) ||
    p.pid.includes(search) ||
    p.user.toLowerCase().includes(search.toLowerCase())
  );

  const getBarWidth = (val) => {
    const num = parseFloat(val) || 0;
    if (num <= 0) return 0;
    if (num <= 5) return Math.min(90, Math.max(4, num * 18));
    return Math.min(100, 90 + ((num - 5) / 95) * 10);
  };

  return (
    <div className="flex flex-col gap-6">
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

        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-start">
          <div className="flex bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
            <button
              onClick={() => setActiveSubTab('processes')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeSubTab === 'processes'
                  ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Active Processes ({processes?.length || 0})
            </button>
            <button
              onClick={() => setActiveSubTab('services')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeSubTab === 'services'
                  ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              System Services ({services?.length || 0})
            </button>
          </div>

          <button 
            onClick={onRefresh} 
            title="Refresh process list"
            className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs transition-colors"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {activeSubTab === 'processes' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Top CPU & Memory Consuming Tasks
            </span>
            <input
              type="text"
              placeholder="Filter by process or PID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:w-60 px-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-xs"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[11px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold">
                  <th className="py-3 px-4">PID</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">CPU %</th>
                  <th className="py-3 px-4">Memory %</th>
                  <th className="py-3 px-4">Command</th>
                  <th className="py-3 px-4">Full Arguments</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filteredProcs.map((p) => (
                  <tr key={p.pid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-sky-600 dark:text-sky-400">{p.pid}</td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{p.user}</td>
                    <td className="py-3 px-4">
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
                    <td className="py-3 px-4">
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
                    <td className="py-3 px-4 font-bold text-slate-800 dark:text-slate-200">{p.command}</td>
                    <td className="py-3 px-4 max-w-[260px] truncate text-slate-400 dark:text-slate-500 font-mono">
                      {p.args || p.command}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => {
                          if (window.confirm(`Are you sure you want to kill PID ${p.pid} (${p.command})?`)) {
                            onKillProcess(p.pid);
                          }
                        }}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors"
                      >
                        Kill
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {services.map((svc) => {
            const isActive = svc.status === 'active';
            return (
              <div 
                key={svc.name} 
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4"
              >
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2.5">
                    <Shield size={18} className="text-indigo-600 dark:text-indigo-400" />
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">{svc.name}.service</h4>
                  </div>
                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                    isActive 
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60' 
                      : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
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
                      <Square size={13} className="text-rose-500" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => onServiceAction(svc.name, 'start')}
                      className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
                    >
                      <Play size={13} className="text-emerald-500" />
                      <span>Start</span>
                    </button>
                  )}

                  <button
                    onClick={() => onServiceAction(svc.name, 'restart')}
                    className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700/80 transition-colors"
                  >
                    <RotateCw size={13} className="text-slate-500" />
                    <span>Restart</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
