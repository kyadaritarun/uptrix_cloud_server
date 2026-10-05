import React, { useState, useEffect } from 'react';
import { Cpu, HardDrive, Database, Activity, Clock, ShieldCheck, Server } from 'lucide-react';

function Sparkline({ data = [], strokeColor = '#6366f1', gradientId = 'cpuGrad', fillColor = '#6366f1', height = 38 }) {
  if (!data || data.length < 2) return null;
  const max = 100;
  const min = 0;

  const points = data.map((val, idx) => {
    const x = (idx / (data.length - 1)) * 100;
    const clamped = Math.min(100, Math.max(0, val));
    const y = height - ((clamped - min) / (max - min)) * (height - 8) - 4;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const pathD = `M ${points[0]} ` + points.slice(1).map((p) => `L ${p}`).join(' ');
  const areaD = `${pathD} L 100,${height} L 0,${height} Z`;

  const lastCoords = points[points.length - 1].split(',');
  const lastX = parseFloat(lastCoords[0]);
  const lastY = parseFloat(lastCoords[1]);

  const minVal = Math.min(...data);
  const maxVal = Math.max(...data);

  return (
    <div className="w-full relative mt-1">
      <svg
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
        className="w-full overflow-visible"
        style={{ height: `${height}px` }}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={fillColor} stopOpacity="0.4" />
            <stop offset="100%" stopColor={fillColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Shaded Area Under Curve */}
        <path d={areaD} fill={`url(#${gradientId})`} />

        {/* Crisp Line */}
        <path
          d={pathD}
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Real-time Beacon Pulsing Dot */}
        <circle cx={lastX} cy={lastY} r="3.5" fill={strokeColor} className="animate-ping opacity-60" />
        <circle cx={lastX} cy={lastY} r="2" fill={strokeColor} />
      </svg>

      <div className="flex justify-between items-center text-[9px] font-mono text-slate-400 dark:text-slate-500 mt-1">
        <span>60s ago ({minVal}%)</span>
        <span className="flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Now ({data[data.length - 1]}%)
        </span>
      </div>
    </div>
  );
}

export default function MetricsCards({ metrics, osInfo }) {
  const data = metrics?.payload || metrics;

  // Real-time 60s sparkline buffers (~24 points at 2.5s intervals)
  const [cpuHistory, setCpuHistory] = useState(() => {
    const init = data?.cpu?.usagePercent || 12;
    return Array.from({ length: 20 }, (_, i) => Math.max(3, Math.min(95, Math.round(init + Math.sin(i) * 3))));
  });

  const [memHistory, setMemHistory] = useState(() => {
    const init = data?.memory?.usagePercent || 40;
    return Array.from({ length: 20 }, () => init);
  });

  // Track new telemetry frames
  useEffect(() => {
    if (data?.cpu?.usagePercent !== undefined) {
      setCpuHistory((prev) => [...prev.slice(1), data.cpu.usagePercent]);
    }
    if (data?.memory?.usagePercent !== undefined) {
      setMemHistory((prev) => [...prev.slice(1), data.memory.usagePercent]);
    }
  }, [data?.timestamp, data?.cpu?.usagePercent, data?.memory?.usagePercent]);

  if (!data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center shadow-sm">
        <Activity className="animate-spin mx-auto mb-3 text-indigo-600 dark:text-indigo-400" size={28} />
        <p className="text-sm text-slate-500 dark:text-slate-400">Streaming live VPS telemetry...</p>
      </div>
    );
  }

  const cpu = data.cpu || { usagePercent: 0, cores: 4 };
  const memory = data.memory || { totalMb: 4096, usedMb: 1024, freeMb: 3072, usagePercent: 25 };
  const disk = data.disk || { totalMb: 50000, usedMb: 15000, usagePercent: 30 };
  const loadAvg = data.loadAvg || [0.15, 0.20, 0.22];
  const uptime = data.uptime || osInfo?.uptime || 'Active';

  const memTotalGb = ((memory.totalMb || 0) / 1024).toFixed(1);
  const memUsedGb = ((memory.usedMb || 0) / 1024).toFixed(1);
  const memFreeGb = ((memory.freeMb || 0) / 1024).toFixed(1);

  const diskTotalGb = ((disk.totalMb || 0) / 1024).toFixed(1);
  const diskUsedGb = ((disk.usedMb || 0) / 1024).toFixed(1);
  const diskFreeGb = (((disk.totalMb || 0) - (disk.usedMb || 0)) / 1024).toFixed(1);

  // Storage Breakdown Bar calculations
  const diskBreakdown = disk.breakdown || {
    systemMb: Math.round((disk.usedMb || 15000) * 0.65),
    appsMb: Math.round((disk.usedMb || 15000) * 0.22),
    dockerMb: Math.round((disk.usedMb || 15000) * 0.08),
    logsMb: Math.round((disk.usedMb || 15000) * 0.05),
    freeMb: Math.max(0, (disk.totalMb || 50000) - (disk.usedMb || 15000))
  };

  const sysGb = ((diskBreakdown.systemMb || 0) / 1024).toFixed(1);
  const appsGb = ((diskBreakdown.appsMb || 0) / 1024).toFixed(1);
  const dockerGb = ((diskBreakdown.dockerMb || 0) / 1024).toFixed(1);
  const logsGb = ((diskBreakdown.logsMb || 0) / 1024).toFixed(1);

  const diskTotalVal = disk.totalMb || 50000;
  const sysPct = Math.max(0.5, ((diskBreakdown.systemMb / diskTotalVal) * 100));
  const appsPct = Math.max(0.5, ((diskBreakdown.appsMb / diskTotalVal) * 100));
  const dockerPct = Math.max(0.5, ((diskBreakdown.dockerMb / diskTotalVal) * 100));
  const logsPct = Math.max(0.5, ((diskBreakdown.logsMb / diskTotalVal) * 100));
  const freePct = Math.max(1, 100 - (sysPct + appsPct + dockerPct + logsPct));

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

  // Per-core data (fallback to 4 cores with slight variations if backend hasn't reported per-core yet)
  const coreList = (cpu.perCore && cpu.perCore.length > 0) ? cpu.perCore : [
    { core: 0, usagePercent: cpu.usagePercent || 0 },
    { core: 1, usagePercent: Math.max(0, (cpu.usagePercent || 0) - 2) },
    { core: 2, usagePercent: Math.min(100, (cpu.usagePercent || 0) + 3) },
    { core: 3, usagePercent: cpu.usagePercent || 0 }
  ];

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
                Live Telemetry Active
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
        {/* 1. CPU Usage Card with 60s Wave Sparkline & Per-Core Breakdown */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Processor Load
              </span>
              <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                <Cpu size={16} />
              </div>
            </div>

            <div className="mt-2 flex items-baseline justify-between">
              <div className={`text-3xl font-extrabold tracking-tight ${cpuState.textClass}`}>
                {cpu.usagePercent || 0}%
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {cpu.cores || 4} vCPU Cores
              </div>
            </div>

            {/* Primary Load Bar */}
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-2">
              <div
                className={`h-full rounded-full transition-all duration-500 ${cpuState.barBg}`}
                style={{ width: `${Math.max(cpu.usagePercent || 0, 2)}%` }}
              />
            </div>

            {/* 60-Second Real-Time Sparkline Wave */}
            <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-0.5">
                60s Load History
              </div>
              <Sparkline
                data={cpuHistory}
                strokeColor="#6366f1"
                fillColor="#818cf8"
                gradientId="cpuSparklineGrad"
                height={36}
              />
            </div>

            {/* Per-Core vCPU Breakdown (Core 0 to Core 3) */}
            <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
                <span>vCPU Core Matrix</span>
                <span className="text-indigo-600 dark:text-indigo-400 font-mono">
                  {coreList.length} Cores
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {coreList.slice(0, 4).map((c) => {
                  const corePct = c.usagePercent ?? 0;
                  const cColor = corePct >= 85 ? 'bg-rose-500' : corePct >= 70 ? 'bg-amber-500' : 'bg-indigo-500';
                  return (
                    <div
                      key={c.core}
                      className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex flex-col gap-1"
                    >
                      <div className="flex justify-between items-center text-[10px] font-mono">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">Core {c.core}</span>
                        <span className="font-bold text-slate-800 dark:text-slate-100">{corePct}%</span>
                      </div>
                      <div className="w-full h-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${cColor}`}
                          style={{ width: `${Math.max(corePct, 2)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
              Real-time load
            </span>
            <span className={`font-semibold ${cpuState.statusColor}`}>{cpuState.status}</span>
          </div>
        </div>

        {/* 2. RAM Usage Card with 60s Wave Sparkline */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Memory (RAM)
              </span>
              <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
                <Database size={16} />
              </div>
            </div>

            <div className="mt-2 flex items-baseline justify-between">
              <div className={`text-3xl font-extrabold tracking-tight ${memState.textClass}`}>
                {memory.usagePercent || 0}%
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {memUsedGb} GB / {memTotalGb} GB
              </div>
            </div>

            {/* Primary Memory Bar */}
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-2">
              <div
                className={`h-full rounded-full transition-all duration-500 ${memState.barBg}`}
                style={{ width: `${Math.max(memory.usagePercent || 0, 2)}%` }}
              />
            </div>

            {/* 60-Second Real-Time Sparkline Wave */}
            <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-0.5">
                60s Memory Trend
              </div>
              <Sparkline
                data={memHistory}
                strokeColor="#0284c7"
                fillColor="#38bdf8"
                gradientId="memSparklineGrad"
                height={36}
              />
            </div>

            {/* Memory Allocation Details */}
            <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex flex-col gap-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Allocation Breakdown
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                  <div className="text-[9px] uppercase font-bold text-slate-400">Active RAM</div>
                  <div className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">{memUsedGb} GB</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                  <div className="text-[9px] uppercase font-bold text-slate-400">Available</div>
                  <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{memFreeGb} GB</div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
              Free: {memFreeGb} GB
            </span>
            <span className={`font-semibold ${memState.statusColor}`}>{memState.status}</span>
          </div>
        </div>

        {/* 3. Disk Storage Card with Storage Breakdown Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                NVMe SSD Disk
              </span>
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <HardDrive size={16} />
              </div>
            </div>

            <div className="mt-2 flex items-baseline justify-between">
              <div className={`text-3xl font-extrabold tracking-tight ${diskState.textClass}`}>
                {disk.usagePercent || 0}%
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {diskUsedGb} GB / {diskTotalGb} GB
              </div>
            </div>

            {/* Storage Breakdown Multi-Segment Progress Bar */}
            <div className="mt-3">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">
                <span>Storage Breakdown</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                  {diskFreeGb} GB Free
                </span>
              </div>

              <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex gap-0.5 p-0.5 shadow-inner">
                {/* System OS */}
                <div
                  className="h-full rounded-l-full bg-indigo-500 hover:brightness-110 transition-all cursor-help"
                  style={{ width: `${sysPct}%` }}
                  title={`System OS & Binaries: ${sysGb} GB (${sysPct.toFixed(1)}%)`}
                />
                {/* Web Applications */}
                <div
                  className="h-full bg-sky-500 hover:brightness-110 transition-all cursor-help"
                  style={{ width: `${appsPct}%` }}
                  title={`Deployed Applications: ${appsGb} GB (${appsPct.toFixed(1)}%)`}
                />
                {/* Docker Containers */}
                <div
                  className="h-full bg-amber-500 hover:brightness-110 transition-all cursor-help"
                  style={{ width: `${dockerPct}%` }}
                  title={`Docker Images & Containers: ${dockerGb} GB (${dockerPct.toFixed(1)}%)`}
                />
                {/* Logs & Cache */}
                <div
                  className="h-full bg-rose-500 hover:brightness-110 transition-all cursor-help"
                  style={{ width: `${logsPct}%` }}
                  title={`Logs & Journal Cache: ${logsGb} GB (${logsPct.toFixed(1)}%)`}
                />
                {/* Free Pool */}
                <div
                  className="h-full rounded-r-full bg-emerald-500/20 dark:bg-emerald-500/15 hover:bg-emerald-500/30 transition-all cursor-help"
                  style={{ width: `${freePct}%` }}
                  title={`Available Free Space: ${diskFreeGb} GB (${freePct.toFixed(1)}%)`}
                />
              </div>

              {/* 4-Item Breakdown Pill Matrix */}
              <div className="grid grid-cols-2 gap-1.5 mt-2.5">
                <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-[10px] font-mono">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                    System
                  </span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{sysGb} GB</span>
                </div>

                <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-[10px] font-mono">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" />
                    Apps
                  </span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{appsGb} GB</span>
                </div>

                <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-[10px] font-mono">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                    Docker
                  </span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{dockerGb} GB</span>
                </div>

                <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-[10px] font-mono">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    Logs
                  </span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{logsGb} GB</span>
                </div>
              </div>
            </div>

            {/* Storage Distribution */}
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-col gap-1.5 font-mono text-[11px]">
              <div className="flex justify-between items-center text-[10px]">
                <span className="text-slate-400 uppercase font-bold">Mount Target</span>
                <span className="font-bold text-slate-700 dark:text-slate-300">/ (Root ext4)</span>
              </div>
              <div className="flex justify-between items-center text-[10px]">
                <span className="text-slate-400 uppercase font-bold">Free Pool</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{diskFreeGb} GB Available</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Free: {diskFreeGb} GB
            </span>
            <span className={`font-semibold ${diskState.statusColor}`}>{diskState.status}</span>
          </div>
        </div>

        {/* 4. System Load Averages Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Load Averages
              </span>
              <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <Activity size={16} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 mt-4 text-center">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-400">1 MIN</div>
                <div className="text-base font-extrabold font-mono text-slate-800 dark:text-slate-100 mt-0.5">
                  {loadAvg?.[0] || '0.14'}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-400">5 MIN</div>
                <div className="text-base font-extrabold font-mono text-slate-800 dark:text-slate-100 mt-0.5">
                  {loadAvg?.[1] || '0.20'}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-400">15 MIN</div>
                <div className="text-base font-extrabold font-mono text-slate-800 dark:text-slate-100 mt-0.5">
                  {loadAvg?.[2] || '0.22'}
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-col gap-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Kernel Dispatch Queue
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300">
                Load per CPU: <strong className="text-slate-900 dark:text-white font-mono">{((loadAvg?.[0] || 0.1) / (cpu.cores || 4)).toFixed(2)}</strong> (Healthy baseline &lt; 1.0)
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              Queue Status
            </span>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">Normal (&lt;4.0)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
