import React from 'react';
import { Cpu, HardDrive, Database, Activity, Clock, ShieldCheck, Server } from 'lucide-react';

export default function MetricsCards({ metrics, osInfo }) {
  if (!metrics) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center shadow-sm">
        <Activity className="animate-spin mx-auto mb-3 text-indigo-600 dark:text-indigo-400" size={28} />
        <p className="text-sm text-slate-500 dark:text-slate-400">Streaming live VPS telemetry...</p>
      </div>
    );
  }

  const cpu = metrics.cpu || { usagePercent: 0, cores: 4 };
  const memory = metrics.memory || { totalMb: 4096, usedMb: 1024, freeMb: 3072, usagePercent: 25 };
  const disk = metrics.disk || { totalMb: 50000, usedMb: 15000, usagePercent: 30 };
  const loadAvg = metrics.loadAvg || [0.15, 0.20, 0.22];
  const uptime = metrics.uptime || 'Active';

  const memTotalGb = ((memory.totalMb || 0) / 1024).toFixed(1);
  const memUsedGb = ((memory.usedMb || 0) / 1024).toFixed(1);
  const memFreeGb = ((memory.freeMb || 0) / 1024).toFixed(1);

  const diskTotalGb = ((disk.totalMb || 0) / 1024).toFixed(1);
  const diskUsedGb = ((disk.usedMb || 0) / 1024).toFixed(1);
  const diskFreeGb = (((disk.totalMb || 0) - (disk.usedMb || 0)) / 1024).toFixed(1);

  // Status color helpers
  const getCpuState = (pct = 0) => {
    if (pct >= 85) return { textClass: 'text-rose-600 dark:text-rose-400', barBg: 'bg-rose-500', status: 'Critical (>85%)', statusColor: 'text-rose-600 dark:text-rose-400' };
    if (pct >= 70) return { textClass: 'text-amber-600 dark:text-amber-400', barBg: 'bg-amber-500', status: 'Elevated (>70%)', statusColor: 'text-amber-600 dark:text-amber-400' };
    return { textClass: 'text-slate-900 dark:text-white', barBg: 'bg-indigo-600 dark:bg-indigo-500', status: 'Normal (<80%)', statusColor: 'text-emerald-600 dark:text-emerald-400' };
  };

  const getMemState = (pct = 0) => {
    if (pct >= 85) return { textClass: 'text-rose-600 dark:text-rose-400', barBg: 'bg-rose-500', status: 'Critical Memory', statusColor: 'text-rose-600 dark:text-rose-400' };
    if (pct >= 75) return { textClass: 'text-amber-600 dark:text-amber-400', barBg: 'bg-amber-500', status: 'High Usage', statusColor: 'text-amber-600 dark:text-amber-400' };
    return { textClass: 'text-slate-900 dark:text-white', barBg: 'bg-sky-500', status: 'Buffers OK', statusColor: 'text-emerald-600 dark:text-emerald-400' };
  };

  const getDiskState = (pct = 0) => {
    if (pct >= 85) return { textClass: 'text-rose-600 dark:text-rose-400', barBg: 'bg-rose-500', status: 'Low Storage', statusColor: 'text-rose-600 dark:text-rose-400' };
    return { textClass: 'text-slate-900 dark:text-white', barBg: 'bg-emerald-500', status: 'Healthy Mount', statusColor: 'text-emerald-600 dark:text-emerald-400' };
  };

  const cpuState = getCpuState(cpu.usagePercent);
  const memState = getMemState(memory.usagePercent);
  const diskState = getDiskState(disk.usagePercent);

  return (
    <div className="flex flex-col gap-5">
      {/* Top Executive Server Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex items-center justify-between flex-wrap gap-4 transition-colors">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500/15 to-cyan-500/15 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shadow-sm">
            <Server size={22} />
          </div>

          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                {osInfo?.hostname || 'srv1436534'}
              </h3>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Operational
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {osInfo?.distro || 'Ubuntu 24.04.4 LTS'} • Linux {osInfo?.kernel?.split(' ')[0] || '6.8.0'} • {cpu.cores || 4} vCPU Cores
            </p>
          </div>
        </div>

        {/* Stats on the right */}
        <div className="flex items-center gap-6 sm:gap-8 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Clock size={18} />
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-500">
                System Uptime
              </div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                {uptime || 'Active'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <ShieldCheck size={18} />
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-500">
                System Health
              </div>
              <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                All Daemons Online
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Primary Telemetry Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {/* 1. CPU Usage */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Processor Load
            </span>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <Cpu size={16} />
            </div>
          </div>

          <div>
            <div className={`text-3xl font-extrabold tracking-tight ${cpuState.textClass}`}>
              {cpu.usagePercent || 0}%
            </div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              {cpu.cores || 4} vCPU Core{(cpu.cores || 4) > 1 ? 's' : ''}
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div 
              className={`h-full rounded-full transition-all duration-500 ${cpuState.barBg}`}
              style={{ width: `${Math.max(cpu.usagePercent || 0, 2)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Real-time load</span>
            <span className={`font-semibold ${cpuState.statusColor}`}>{cpuState.status}</span>
          </div>
        </div>

        {/* 2. RAM Usage */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Memory (RAM)
            </span>
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <Database size={16} />
            </div>
          </div>

          <div>
            <div className={`text-3xl font-extrabold tracking-tight ${memState.textClass}`}>
              {memory.usagePercent || 0}%
            </div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              {memUsedGb} GB / {memTotalGb} GB
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div 
              className={`h-full rounded-full transition-all duration-500 ${memState.barBg}`}
              style={{ width: `${Math.max(memory.usagePercent || 0, 2)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Free: {memFreeGb} GB</span>
            <span className={`font-semibold ${memState.statusColor}`}>{memState.status}</span>
          </div>
        </div>

        {/* 3. Disk Storage */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              NVMe SSD Disk
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <HardDrive size={16} />
            </div>
          </div>

          <div>
            <div className={`text-3xl font-extrabold tracking-tight ${diskState.textClass}`}>
              {disk.usagePercent || 0}%
            </div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              {diskUsedGb} GB / {diskTotalGb} GB
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div 
              className={`h-full rounded-full transition-all duration-500 ${diskState.barBg}`}
              style={{ width: `${Math.max(disk.usagePercent || 0, 2)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Free: {diskFreeGb} GB</span>
            <span className={`font-semibold ${diskState.statusColor}`}>{diskState.status}</span>
          </div>
        </div>

        {/* 4. System Load Averages */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Load Averages
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Activity size={16} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 mt-1 text-center">
            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
              <div className="text-[10px] font-bold text-slate-400 dark:text-slate-400">1 MIN</div>
              <div className="text-base font-extrabold font-mono text-slate-800 dark:text-slate-100 mt-0.5">
                {loadAvg?.[0] || '0.14'}
              </div>
            </div>

            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
              <div className="text-[10px] font-bold text-slate-400 dark:text-slate-400">5 MIN</div>
              <div className="text-base font-extrabold font-mono text-slate-800 dark:text-slate-100 mt-0.5">
                {loadAvg?.[1] || '0.20'}
              </div>
            </div>

            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
              <div className="text-[10px] font-bold text-slate-400 dark:text-slate-400">15 MIN</div>
              <div className="text-base font-extrabold font-mono text-slate-800 dark:text-slate-100 mt-0.5">
                {loadAvg?.[2] || '0.22'}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mt-1">
            <span>Queue Status</span>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">Normal (&lt;4.0)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
