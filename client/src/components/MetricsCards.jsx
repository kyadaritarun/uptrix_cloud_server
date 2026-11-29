import React, { useState, useEffect } from 'react';
import {
  Cpu,
  HardDrive,
  Database,
  Activity,
  Copy,
  Check,
  Plus,
  Lock,
  Terminal as TerminalIcon,
  RotateCw,
  ShieldCheck,
  ShieldAlert,
  Rocket,
  Clock,
  AlertTriangle,
  Play,
  Pause,
  Network,
  CheckCircle2
} from 'lucide-react';

function formatNetRate(kbps = 0) {
  const v = Number(kbps) || 0;
  if (v >= 1024) return `${(v / 1024).toFixed(1)} MB/s`;
  return `${v.toFixed(1)} KB/s`;
}

function Sparkline({
  data = [],
  secondaryData = null,
  strokeColor = '#6366f1',
  secondaryColor = '#10b981',
  gradientId = 'cpuGrad',
  fillColor = '#6366f1',
  height = 38,
  maxValOverride = 100,
  unit = '%'
}) {
  const [hoverIdx, setHoverIdx] = useState(null);
  if (!data || data.length < 2) return null;

  const max = maxValOverride || Math.max(10, ...data, ...(secondaryData || []));
  const min = 0;

  const toPoints = (arr) => arr.map((val, idx) => {
    const x = (idx / (arr.length - 1)) * 100;
    const clamped = Math.min(max, Math.max(min, val));
    const y = height - ((clamped - min) / (max - min || 1)) * (height - 8) - 4;
    return [x, y, val];
  });

  const pts = toPoints(data);
  const pathD = `M ${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)} ` + pts.slice(1).map((p) => `L ${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const areaD = `${pathD} L 100,${height} L 0,${height} Z`;
  const last = pts[pts.length - 1];

  let secPathD = null;
  if (secondaryData && secondaryData.length >= 2) {
    const sPts = toPoints(secondaryData);
    secPathD = `M ${sPts[0][0].toFixed(1)},${sPts[0][1].toFixed(1)} ` + sPts.slice(1).map((p) => `L ${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  }

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHoverIdx(Math.round(ratio * (data.length - 1)));
  };

  const shownIdx = hoverIdx !== null ? hoverIdx : data.length - 1;
  const minSample = Math.min(...data);

  return (
    <div className="w-full relative mt-1">
      <svg
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
        className="w-full overflow-visible cursor-crosshair"
        style={{ height: `${height}px` }}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={fillColor} stopOpacity="0.35" />
            <stop offset="100%" stopColor={fillColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        <path d={areaD} fill={`url(#${gradientId})`} />
        <path d={pathD} fill="none" stroke={strokeColor} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        {secPathD && (
          <path d={secPathD} fill="none" stroke={secondaryColor} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 1.5" />
        )}

        {hoverIdx !== null && pts[hoverIdx] ? (
          <circle cx={pts[hoverIdx][0]} cy={pts[hoverIdx][1]} r="2.5" fill={strokeColor} />
        ) : (
          <>
            <circle cx={last[0]} cy={last[1]} r="3.5" fill={strokeColor} className="animate-ping opacity-60" />
            <circle cx={last[0]} cy={last[1]} r="2" fill={strokeColor} />
          </>
        )}
      </svg>

      <div className="flex justify-between items-center text-[9px] font-mono text-slate-400 dark:text-slate-500 mt-1">
        <span>Min {minSample}{unit}</span>
        <span className="flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          {hoverIdx !== null ? `Sample: ${data[shownIdx]}${unit}` : `Now (${data[data.length - 1]}${unit})`}
        </span>
      </div>
    </div>
  );
}

export default function MetricsCards({
  metrics,
  vpsStatus,
  deployments = [],
  firewallSummary = null,
  sslSummary = null,
  streamPaused = false,
  onToggleStream,
  onNavigateTab,
  onOpenDeploy,
  onQuickAction,
  onDeployAction
}) {
  const data = metrics?.payload || metrics;
  const [copiedIp, setCopiedIp] = useState(false);

  const [cpuHistory, setCpuHistory] = useState(() => {
    const init = data?.cpu?.usagePercent || 12;
    return Array.from({ length: 20 }, (_, i) => Math.max(3, Math.min(95, Math.round(init + Math.sin(i) * 3))));
  });
  const [memHistory, setMemHistory] = useState(() => {
    const init = data?.memory?.usagePercent || 40;
    return Array.from({ length: 20 }, () => init);
  });
  const [rxHistory, setRxHistory] = useState(() => Array.from({ length: 20 }, () => 120));
  const [txHistory, setTxHistory] = useState(() => Array.from({ length: 20 }, () => 85));

  useEffect(() => {
    if (streamPaused) return;
    if (data?.cpu?.usagePercent !== undefined) {
      setCpuHistory((prev) => [...prev.slice(1), data.cpu.usagePercent]);
    }
    if (data?.memory?.usagePercent !== undefined) {
      setMemHistory((prev) => [...prev.slice(1), data.memory.usagePercent]);
    }
    if (data?.network?.rxKbps !== undefined) {
      setRxHistory((prev) => [...prev.slice(1), data.network.rxKbps]);
    }
    if (data?.network?.txKbps !== undefined) {
      setTxHistory((prev) => [...prev.slice(1), data.network.txKbps]);
    }
  }, [data?.timestamp, data?.cpu?.usagePercent, data?.memory?.usagePercent, data?.network?.rxKbps, data?.network?.txKbps, streamPaused]);

  const handleCopyIp = () => {
    const ip = vpsStatus?.host || '';
    if (!ip) return;
    navigator.clipboard?.writeText(ip);
    setCopiedIp(true);
    setTimeout(() => setCopiedIp(false), 1800);
  };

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
  const net = data.network || { rxKbps: 0, txKbps: 0, activeConnections: 0 };
  const loadAvg = data.loadAvg || [0.15, 0.20, 0.22];
  const uptimeText = data.uptime || vpsStatus?.osInfo?.uptime || 'Active';
  const hostIp = vpsStatus?.host || '127.0.0.1';

  const memTotalGb = ((memory.totalMb || 0) / 1024).toFixed(1);
  const memUsedGb = ((memory.usedMb || 0) / 1024).toFixed(1);
  const memFreeGb = ((memory.freeMb || 0) / 1024).toFixed(1);

  const diskTotalGb = ((disk.totalMb || 0) / 1024).toFixed(1);
  const diskUsedGb = ((disk.usedMb || 0) / 1024).toFixed(1);
  const diskFreeGb = (((disk.totalMb || 0) - (disk.usedMb || 0)) / 1024).toFixed(1);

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

  const runningApps = deployments.filter((d) => d.status === 'healthy').length;
  const stoppedApps = deployments.filter((d) => d.status === 'stopped');
  const failedApps = deployments.filter((d) => d.status === 'failed');

  const ufwActive = firewallSummary?.active;
  const fwScore = firewallSummary?.securityAudit?.overallScore ?? null;
  const sslSecured = sslSummary?.stats?.securedDomains ?? null;
  const sslTotal = sslSummary?.stats?.totalDomains ?? null;
  const sslExpiring = (sslSummary?.certificates || []).filter((c) => !c.isExpired && c.daysRemaining <= 14).length;
  const httpOnlyCount = (sslSummary?.domains || []).filter((d) => !d.hasSsl).length;

  // Smart Attention Banner priority
  let attentionAlert = null;
  if (stoppedApps.length > 0) {
    attentionAlert = {
      tone: 'rose',
      text: `${stoppedApps.length} deployment${stoppedApps.length > 1 ? 's' : ''} stopped (${stoppedApps[0].name})`,
      ctaLabel: 'Quick Start',
      onClick: () => onDeployAction && onDeployAction(stoppedApps[0].id, 'restart')
    };
  } else if (failedApps.length > 0) {
    attentionAlert = {
      tone: 'rose',
      text: `${failedApps.length} deployment${failedApps.length > 1 ? 's' : ''} errored (${failedApps[0].name})`,
      ctaLabel: 'Inspect Apps',
      onClick: () => onNavigateTab && onNavigateTab('deployments')
    };
  } else if (firewallSummary && !ufwActive) {
    attentionAlert = {
      tone: 'amber',
      text: 'UFW Firewall is inactive — listening host ports are unfiltered',
      ctaLabel: 'Review Firewall',
      onClick: () => onNavigateTab && onNavigateTab('security')
    };
  } else if (httpOnlyCount > 0) {
    attentionAlert = {
      tone: 'amber',
      text: `${httpOnlyCount} domain${httpOnlyCount > 1 ? 's are' : ' is'} running HTTP only without SSL encryption`,
      ctaLabel: 'Enable HTTPS',
      onClick: () => onNavigateTab && onNavigateTab('ssl')
    };
  } else if (sslExpiring > 0) {
    attentionAlert = {
      tone: 'amber',
      text: `${sslExpiring} SSL certificate${sslExpiring > 1 ? 's' : ''} expiring within 14 days`,
      ctaLabel: 'Renew SSL',
      onClick: () => onNavigateTab && onNavigateTab('ssl')
    };
  } else if ((cpu.usagePercent || 0) >= 85 || (disk.usagePercent || 0) >= 85) {
    attentionAlert = {
      tone: 'rose',
      text: `High resource pressure detected (CPU ${cpu.usagePercent}% • Disk ${disk.usagePercent}%)`,
      ctaLabel: 'View Processes',
      onClick: () => onNavigateTab && onNavigateTab('processes')
    };
  }

  const cpuState = (cpu.usagePercent || 0) >= 85
    ? { textClass: 'text-rose-600 dark:text-rose-400', barBg: 'bg-rose-500', status: 'Critical (>85%)', statusColor: 'text-rose-600 dark:text-rose-400' }
    : (cpu.usagePercent || 0) >= 70
      ? { textClass: 'text-amber-600 dark:text-amber-400', barBg: 'bg-amber-500', status: 'Elevated (>70%)', statusColor: 'text-amber-600 dark:text-amber-400' }
      : { textClass: 'text-slate-900 dark:text-white', barBg: 'bg-indigo-600 dark:bg-indigo-500', status: 'Normal (<80%)', statusColor: 'text-emerald-600 dark:text-emerald-400' };

  const memState = (memory.usagePercent || 0) >= 85
    ? { textClass: 'text-rose-600 dark:text-rose-400', barBg: 'bg-rose-500', status: 'Critical Memory', statusColor: 'text-rose-600 dark:text-rose-400' }
    : (memory.usagePercent || 0) >= 75
      ? { textClass: 'text-amber-600 dark:text-amber-400', barBg: 'bg-amber-500', status: 'High Usage', statusColor: 'text-amber-600 dark:text-amber-400' }
      : { textClass: 'text-slate-900 dark:text-white', barBg: 'bg-sky-500', status: 'Buffers OK', statusColor: 'text-emerald-600 dark:text-emerald-400' };

  const diskState = (disk.usagePercent || 0) >= 85
    ? { textClass: 'text-rose-600 dark:text-rose-400', status: 'Low Storage', statusColor: 'text-rose-600 dark:text-rose-400' }
    : { textClass: 'text-slate-900 dark:text-white', status: 'Healthy Mount', statusColor: 'text-emerald-600 dark:text-emerald-400' };

  const coreList = (cpu.perCore && cpu.perCore.length > 0) ? cpu.perCore : [
    { core: 0, usagePercent: cpu.usagePercent || 0 },
    { core: 1, usagePercent: Math.max(0, (cpu.usagePercent || 0) - 2) },
    { core: 2, usagePercent: Math.min(100, (cpu.usagePercent || 0) + 3) },
    { core: 3, usagePercent: cpu.usagePercent || 0 }
  ];

  const netMax = Math.max(100, ...rxHistory, ...txHistory);

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Overview Welcome Header + Quick Actions */}
      <div className="-mt-3 sm:-mt-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>
              Welcome to{' '}
              <span className="bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-400 dark:from-sky-400 dark:via-cyan-300 dark:to-cyan-200 bg-clip-text text-transparent font-extrabold">
                NovaClouds
              </span>
            </span>
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time infrastructure telemetry, fleet health &amp; deployments.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onToggleStream && (
            <button
              onClick={onToggleStream}
              title={streamPaused ? 'Resume live telemetry' : 'Pause live telemetry'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors shadow-2xs ${
                streamPaused
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
              }`}
            >
              {streamPaused ? (
                <>
                  <Play size={11} className="fill-current" />
                  <span>Paused</span>
                </>
              ) : (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Live Telemetry</span>
                  <Pause size={10} className="opacity-70" />
                </>
              )}
            </button>
          )}

          <button
            onClick={handleCopyIp}
            title="Copy VPS host IP address"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs transition-colors"
          >
            <span>{hostIp}</span>
            {copiedIp ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} className="text-slate-400" />}
          </button>

          {onOpenDeploy && (
            <button
              onClick={onOpenDeploy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20 transition-colors"
            >
              <Plus size={14} />
              <span>Deploy App</span>
            </button>
          )}

          {onNavigateTab && (
            <>
              <button
                onClick={() => onNavigateTab('ssl')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs transition-colors"
              >
                <Lock size={12} className="text-emerald-600 dark:text-emerald-400" />
                <span>SSL</span>
              </button>

              <button
                onClick={() => onNavigateTab('terminal')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs transition-colors"
              >
                <TerminalIcon size={12} className="text-indigo-500" />
                <span>Shell</span>
              </button>
            </>
          )}

          {onQuickAction && (
            <button
              onClick={() => onQuickAction('Reload Nginx', 'nginx -t && systemctl reload nginx')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs transition-colors"
            >
              <RotateCw size={12} className="text-cyan-600 dark:text-cyan-400" />
              <span className="hidden sm:inline">Reload Nginx</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Executive Fleet & Security Pulse Strip (4 Compact Clickable Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
              Host &amp; Uptime
            </span>
            <div className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white mt-0.5 truncate">
              {uptimeText} • {cpu.cores || 4} vCPU / {memTotalGb} GB
            </div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
            <Clock size={15} />
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab && onNavigateTab('deployments')}
          className="text-left p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 shadow-sm transition-all flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
              Apps Fleet
            </span>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <span className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white">
                {runningApps} / {deployments.length} Running
              </span>
              {stoppedApps.length > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  {stoppedApps.length} Stopped
                </span>
              )}
              {failedApps.length > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  {failedApps.length} Error
                </span>
              )}
            </div>
          </div>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
            stoppedApps.length > 0 || failedApps.length > 0
              ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
              : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
          }`}>
            <Rocket size={15} />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab && onNavigateTab('security')}
          className="text-left p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 shadow-sm transition-all flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
              Firewall Shield
            </span>
            <div className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white mt-0.5 truncate">
              {firewallSummary
                ? `${ufwActive ? 'UFW Active' : 'UFW Inactive'}${fwScore !== null ? ` • ${fwScore}% Score` : ''}`
                : 'Inspecting UFW...'}
            </div>
          </div>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
            firewallSummary && !ufwActive
              ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
              : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
          }`}>
            {firewallSummary && !ufwActive ? <ShieldAlert size={15} /> : <ShieldCheck size={15} />}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab && onNavigateTab('ssl')}
          className="text-left p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 shadow-sm transition-all flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
              SSL Coverage
            </span>
            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white truncate">
                {sslSummary
                  ? `${sslSecured} / ${sslTotal} HTTPS Secured`
                  : 'Scanning TLS...'}
              </span>
              {sslExpiring > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  {sslExpiring} Exp
                </span>
              )}
            </div>
          </div>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
            httpOnlyCount > 0 || sslExpiring > 0
              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
              : 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400'
          }`}>
            <Lock size={15} />
          </div>
        </button>
      </div>

      {/* 3. Smart Attention / System Status Banner */}
      {attentionAlert ? (
        <div className={`px-4 py-2.5 rounded-xl border flex items-center justify-between gap-3 flex-wrap shadow-2xs ${
          attentionAlert.tone === 'rose'
            ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900/60 border-l-4 border-l-rose-500 text-rose-900 dark:text-rose-200'
            : 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200 dark:border-amber-900/60 border-l-4 border-l-amber-500 text-amber-900 dark:text-amber-200'
        }`}>
          <div className="flex items-center gap-2 text-xs font-medium">
            <AlertTriangle size={14} className={attentionAlert.tone === 'rose' ? 'text-rose-600 dark:text-rose-400 shrink-0' : 'text-amber-600 dark:text-amber-400 shrink-0'} />
            <span>
              <strong className="font-bold">Attention:</strong> {attentionAlert.text}
            </span>
          </div>
          <button
            onClick={attentionAlert.onClick}
            className="px-3 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shadow-2xs shrink-0"
          >
            {attentionAlert.ctaLabel}
          </button>
        </div>
      ) : (
        <div className="px-4 py-2 rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            All monitored services, deployments, and security policies are healthy.
          </span>
          <span className="text-[11px] font-mono text-emerald-700/80 dark:text-emerald-400/80 hidden sm:inline">
            0 active alerts
          </span>
        </div>
      )}

      {/* 4. 4 Main Hardware & Network Telemetry Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Processor Load */}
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

            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-2">
              <div
                className={`h-full rounded-full transition-all duration-500 ${cpuState.barBg}`}
                style={{ width: `${Math.max(cpu.usagePercent || 0, 2)}%` }}
              />
            </div>

            <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <Sparkline
                data={cpuHistory}
                strokeColor="#6366f1"
                fillColor="#818cf8"
                gradientId="cpuSparklineGrad"
                height={36}
              />
            </div>

            <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 gap-1.5">
              {coreList.slice(0, 4).map((c) => {
                const corePct = c.usagePercent ?? 0;
                const cColor = corePct >= 85 ? 'bg-rose-500' : corePct >= 70 ? 'bg-amber-500' : 'bg-indigo-500';
                return (
                  <div key={c.core} className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex flex-col gap-1">
                    <div className="flex justify-between items-center text-[10px] font-mono">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">Core {c.core}</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100">{corePct}%</span>
                    </div>
                    <div className="w-full h-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div className={`h-full rounded-full transition-all duration-500 ${cColor}`} style={{ width: `${Math.max(corePct, 2)}%` }} />
                    </div>
                  </div>
                );
              })}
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

        {/* Card 2: Memory (RAM) */}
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

            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-2">
              <div
                className={`h-full rounded-full transition-all duration-500 ${memState.barBg}`}
                style={{ width: `${Math.max(memory.usagePercent || 0, 2)}%` }}
              />
            </div>

            <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <Sparkline
                data={memHistory}
                strokeColor="#0284c7"
                fillColor="#38bdf8"
                gradientId="memSparklineGrad"
                height={36}
              />
            </div>

            <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 gap-2 text-[11px] font-mono">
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

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
              Free: {memFreeGb} GB
            </span>
            <span className={`font-semibold ${memState.statusColor}`}>{memState.status}</span>
          </div>
        </div>

        {/* Card 3: NVMe SSD Disk */}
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

            <div className="mt-3">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">
                <span>Storage Breakdown</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                  {diskFreeGb} GB Free
                </span>
              </div>

              <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex gap-0.5 p-0.5 shadow-inner">
                <div className="h-full rounded-l-full bg-indigo-500 hover:brightness-110 transition-all cursor-help" style={{ width: `${sysPct}%` }} title={`System OS: ${sysGb} GB`} />
                <div className="h-full bg-sky-500 hover:brightness-110 transition-all cursor-help" style={{ width: `${appsPct}%` }} title={`Apps: ${appsGb} GB`} />
                <div className="h-full bg-amber-500 hover:brightness-110 transition-all cursor-help" style={{ width: `${dockerPct}%` }} title={`Docker: ${dockerGb} GB`} />
                <div className="h-full bg-rose-500 hover:brightness-110 transition-all cursor-help" style={{ width: `${logsPct}%` }} title={`Logs: ${logsGb} GB`} />
                <div className="h-full rounded-r-full bg-emerald-500/20 dark:bg-emerald-500/15" style={{ width: `${freePct}%` }} title={`Free: ${diskFreeGb} GB`} />
              </div>

              <div className="grid grid-cols-2 gap-1.5 mt-2.5">
                <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-[10px] font-mono">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400"><span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />System</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{sysGb} GB</span>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-[10px] font-mono">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400"><span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" />Apps</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{appsGb} GB</span>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-[10px] font-mono">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400"><span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />Docker</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{dockerGb} GB</span>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-[10px] font-mono">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400"><span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />Logs</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{logsGb} GB</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Mount: / (ext4)
            </span>
            <span className={`font-semibold ${diskState.statusColor}`}>{diskState.status}</span>
          </div>
        </div>

        {/* Card 4: Network I/O & System Load */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Network I/O &amp; Load
              </span>
              <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
                <Network size={16} />
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div className="p-2 rounded-xl bg-cyan-50/70 dark:bg-cyan-950/30 border border-cyan-200/60 dark:border-cyan-800/50">
                <div className="text-[9px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">Inbound RX</div>
                <div className="text-sm sm:text-base font-extrabold font-mono text-slate-900 dark:text-white mt-0.5">
                  {formatNetRate(net.rxKbps)}
                </div>
              </div>
              <div className="p-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/50">
                <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Outbound TX</div>
                <div className="text-sm sm:text-base font-extrabold font-mono text-slate-900 dark:text-white mt-0.5">
                  {formatNetRate(net.txKbps)}
                </div>
              </div>
            </div>

            <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <Sparkline
                data={rxHistory}
                secondaryData={txHistory}
                strokeColor="#0891b2"
                secondaryColor="#10b981"
                fillColor="#06b6d4"
                gradientId="netSparklineGrad"
                height={36}
                maxValOverride={netMax}
                unit=" KB/s"
              />
            </div>

            <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-3 gap-1.5 text-center">
              <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/60 dark:border-slate-700/60">
                <div className="text-[9px] font-bold text-slate-400">1M</div>
                <div className="text-xs font-extrabold font-mono text-slate-800 dark:text-slate-100">{loadAvg?.[0] ?? '0.14'}</div>
              </div>
              <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/60 dark:border-slate-700/60">
                <div className="text-[9px] font-bold text-slate-400">5M</div>
                <div className="text-xs font-extrabold font-mono text-slate-800 dark:text-slate-100">{loadAvg?.[1] ?? '0.20'}</div>
              </div>
              <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/60 dark:border-slate-700/60">
                <div className="text-[9px] font-bold text-slate-400">15M</div>
                <div className="text-xs font-extrabold font-mono text-slate-800 dark:text-slate-100">{loadAvg?.[2] ?? '0.22'}</div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 animate-pulse" />
              {net.activeConnections ?? 0} Active TCP
            </span>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              Load/Core {((loadAvg?.[0] || 0.1) / (cpu.cores || 4)).toFixed(2)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
