import React, { useMemo } from 'react';
import {
  Rocket,
  Plus,
  ExternalLink,
  Play,
  Activity,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Terminal as TerminalIcon
} from 'lucide-react';
import TypeBadge from './TypeBadge';

function timeAgo(dateStr) {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  if (Number.isNaN(diff) || diff < 0) return 'just now';
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

export default function OverviewBottomGrid({
  deployments = [],
  sslSummary = null,
  firewallSummary = null,
  daemons = [],
  sessions = [],
  onNavigateTab,
  onOpenDeploy,
  onDeployAction,
  onOpenLogs
}) {
  const snapshotApps = useMemo(() => {
    // Surface stopped/failed apps first so issues are impossible to miss, then most recent
    return [...deployments]
      .sort((a, b) => {
        const rank = (s) => (s === 'stopped' ? 0 : s === 'failed' ? 1 : s === 'deploying' ? 2 : 3);
        const diff = rank(a.status) - rank(b.status);
        if (diff !== 0) return diff;
        return new Date(b.lastDeployed || 0) - new Date(a.lastDeployed || 0);
      })
      .slice(0, 5);
  }, [deployments]);

  // Build real recent activity events from deployments, SSL, firewall & active SSH sessions
  const recentActivity = useMemo(() => {
    const events = [];

    deployments.slice(0, 4).forEach((d) => {
      if (!d.lastDeployed) return;
      const actionLabel = d.status === 'stopped'
        ? `${d.name} stopped`
        : d.status === 'failed'
          ? `${d.name} build failed`
          : `${d.name} deployed`;
      events.push({
        id: `dep-${d.id}`,
        ts: new Date(d.lastDeployed).getTime() || 0,
        title: actionLabel,
        time: timeAgo(d.lastDeployed),
        dot: d.status === 'stopped' || d.status === 'failed' ? 'bg-rose-500' : 'bg-emerald-500',
        tab: 'deployments'
      });
    });

    (sslSummary?.certificates || []).slice(0, 2).forEach((c) => {
      events.push({
        id: `ssl-${c.name}`,
        ts: Date.now() - Math.max(1, (90 - (c.daysRemaining || 80))) * 86400000,
        title: `SSL active for ${c.primaryDomain || c.name}`,
        time: `${c.daysRemaining ?? '—'}d left`,
        dot: c.isExpired ? 'bg-rose-500' : 'bg-sky-500',
        tab: 'ssl'
      });
    });

    if (firewallSummary) {
      events.push({
        id: 'fw-audit',
        ts: Date.now() - 3600000,
        title: `UFW ${firewallSummary.active ? 'active' : 'inactive'} • ${firewallSummary.rules?.length || 0} rules`,
        time: `${firewallSummary.securityAudit?.overallScore ?? 70}% score`,
        dot: firewallSummary.active ? 'bg-indigo-500' : 'bg-amber-500',
        tab: 'security'
      });
    }

    if (sessions && sessions.length > 0) {
      events.push({
        id: `ssh-${sessions[0].user}-${sessions[0].line}`,
        ts: Date.now() - 600000,
        title: `SSH session ${sessions[0].user} (${sessions[0].from})`,
        time: 'active',
        dot: 'bg-cyan-500',
        tab: 'terminal'
      });
    }

    return events.sort((a, b) => b.ts - a.ts).slice(0, 4);
  }, [deployments, sslSummary, firewallSummary, sessions]);

  const daemonPills = (daemons && daemons.length > 0) ? daemons : [
    { id: 'nginx', name: 'Nginx', status: 'active' },
    { id: 'postgresql', name: 'PostgreSQL', status: 'active' },
    { id: 'docker', name: 'Docker', status: 'active' },
    { id: 'ssh', name: 'SSH', status: 'active' }
  ];

  const shortDaemonName = (d) => {
    if (d.id === 'nginx') return 'Nginx';
    if (d.id === 'postgresql') return 'PostgreSQL';
    if (d.id === 'docker') return 'Docker';
    if (d.id === 'ssh') return 'SSH';
    return d.name;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Active Deployments Snapshot Table */}
      <div className="lg:col-span-7 xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden flex flex-col justify-between">
        <div>
          <div className="px-5 py-4 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
                <Rocket size={15} />
              </div>
              <h3 className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white">
                Active Deployments Snapshot
              </h3>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => onNavigateTab && onNavigateTab('deployments')}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                View All ({deployments.length})
              </button>
              {onOpenDeploy && (
                <button
                  onClick={onOpenDeploy}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
                >
                  <Plus size={13} />
                  <span className="hidden sm:inline">Deploy</span>
                </button>
              )}
            </div>
          </div>

          {snapshotApps.length === 0 ? (
            <div className="py-12 px-5 text-center flex flex-col items-center">
              <div className="w-11 h-11 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800 flex items-center justify-center text-cyan-600 dark:text-cyan-400 mb-3">
                <Rocket size={19} />
              </div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">No Apps Deployed Yet</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mt-1 mb-4">
                Deploy Node.js, Python, Static, or Docker apps directly from Git.
              </p>
              {onOpenDeploy && (
                <button
                  onClick={onOpenDeploy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
                >
                  <Plus size={14} /> Deploy First App
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[10px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold whitespace-nowrap">
                    <th className="py-2.5 px-4">Application</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4">Domain</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  {snapshotApps.map((app) => {
                    const isStopped = app.status === 'stopped';
                    const isFailed = app.status === 'failed';
                    const isDeploying = app.status === 'deploying';
                    const primaryDomain = app.domain ? String(app.domain).split(/[\s,]+/).filter(Boolean)[0] : null;
                    const statusLabel = app.status === 'healthy' ? 'Running' : isStopped ? 'Stopped' : isFailed ? 'Error' : isDeploying ? 'Deploying' : (app.status || 'Unknown');

                    return (
                      <tr
                        key={app.id}
                        className={`transition-colors ${
                          isStopped
                            ? 'bg-rose-50/90 dark:bg-rose-950/35 hover:bg-rose-100/75 dark:hover:bg-rose-950/50'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/35'
                        }`}
                      >
                        <td className={`py-2.5 px-4 whitespace-nowrap ${isStopped ? 'shadow-[inset_3px_0_0_#f43f5e]' : ''}`}>
                          <button
                            type="button"
                            onClick={() => onOpenLogs ? onOpenLogs(app) : (onNavigateTab && onNavigateTab('deployments'))}
                            className={`font-semibold hover:underline text-left ${isStopped ? 'text-rose-900 dark:text-rose-200' : 'text-slate-900 dark:text-white'}`}
                          >
                            {app.name}
                          </button>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <TypeBadge type={app.type} />
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              app.status === 'healthy'
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : isStopped || isFailed
                                  ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                  : 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                            }`}>
                              {statusLabel}
                            </span>
                            {isStopped && onDeployAction && (
                              <button
                                onClick={() => onDeployAction(app.id, 'restart')}
                                title={`Start ${app.name}`}
                                className="p-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                              >
                                <Play size={10} className="fill-current" />
                              </button>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-4 max-w-[220px]">
                          {primaryDomain ? (
                            <a
                              href={`https://${primaryDomain}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 font-mono text-[11px] truncate max-w-full hover:underline"
                            >
                              <span className="truncate">{primaryDomain}</span>
                              <ExternalLink size={10} className="shrink-0 opacity-60" />
                            </a>
                          ) : (
                            <span className="font-mono text-[11px] text-slate-400">:{app.port || 3000}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Right: Recent Server Activity + Daemon Health Pills */}
      <div className="lg:col-span-5 xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity size={15} className="text-indigo-500" />
              Recent Server Activity
            </h3>
            <button
              onClick={() => onNavigateTab && onNavigateTab('applogs')}
              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Live Logs →
            </button>
          </div>

          {recentActivity.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500 py-4">
              Monitoring deployments, TLS certificates, and host events...
            </p>
          ) : (
            <div className="space-y-2.5">
              {recentActivity.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onNavigateTab && onNavigateTab(ev.tab)}
                  className="w-full text-left flex items-center justify-between gap-2 py-1 px-2 -mx-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${ev.dot}`} />
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                      {ev.title}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
                    {ev.time}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Daemon Health
            </span>
            <button
              onClick={() => onNavigateTab && onNavigateTab('processes')}
              className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
            >
              Manage →
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {daemonPills.slice(0, 4).map((d) => {
              const online = d.status === 'active';
              return (
                <button
                  key={d.id || d.service}
                  type="button"
                  onClick={() => onNavigateTab && onNavigateTab(d.id === 'ssh' ? 'terminal' : d.id === 'postgresql' ? 'test-servers' : 'processes')}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between gap-1.5 transition-colors ${
                    online
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60'
                      : 'bg-rose-50/80 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70 hover:bg-rose-100/80 dark:hover:bg-rose-950/60'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${online ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                    <span className="truncate">{shortDaemonName(d)}</span>
                  </span>
                  <span className="text-[10px] opacity-80 shrink-0">{online ? 'Online' : 'Offline'}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
