import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Shield,
  Plus,
  Trash2,
  RefreshCw,
  Power,
  Globe,
  Lock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Server,
  Key,
  Search,
  Layers,
  Activity,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Ban,
  Check,
  X
} from 'lucide-react';
import PaginationBar from './PaginationBar';

export default function FirewallSecurityView({ vpsStatus, showNotification }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all'); // all, allow, deny, limit
  const [activeTab, setActiveTab] = useState('rules'); // 'rules' | 'sockets'
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [quickBusyKey, setQuickBusyKey] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(15);

  // Add Rule Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [newRule, setNewRule] = useState({
    port: '80',
    proto: 'tcp',
    action: 'allow',
    fromType: 'anywhere',
    fromIp: '',
    comment: 'Web HTTP Traffic'
  });

  // In-app Confirmation Modals (replaces window.confirm)
  const [toggleConfirmOpen, setToggleConfirmOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteStep, setDeleteStep] = useState(1);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchFirewall = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/firewall');
      if (!res.ok) throw new Error('Failed to fetch firewall data');
      const json = await res.json();
      setData(json);

      if (!data && json.rules?.length === 0 && json.listeningPorts?.length > 0) {
        setActiveTab('sockets');
      }

      if (isManual && showNotification) {
        showNotification('Firewall & port security scan updated!');
      }
    } catch (err) {
      console.error('Firewall fetch error:', err);
      if (showNotification) showNotification(`Firewall error: ${err.message}`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchFirewall();
  }, [vpsStatus?.connected, vpsStatus?.isDemo]);

  const handleConfirmToggle = async () => {
    if (!data || toggling) return;
    const targetState = !data.active;
    setToggling(true);
    try {
      const res = await fetch('/api/firewall/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enable: targetState })
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to toggle firewall');
      setToggleConfirmOpen(false);
      if (showNotification) {
        showNotification(targetState ? 'UFW Firewall is now ACTIVE and enforcing rules!' : 'UFW Firewall has been DISABLED.');
      }
      await fetchFirewall();
    } catch (err) {
      if (showNotification) showNotification(`Toggle failed: ${err.message}`);
    } finally {
      setToggling(false);
    }
  };

  const handleReload = async () => {
    setReloading(true);
    try {
      const res = await fetch('/api/firewall/reload', { method: 'POST' });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to reload firewall');
      if (showNotification) showNotification('Firewall rules reloaded successfully.');
      await fetchFirewall();
    } catch (err) {
      if (showNotification) showNotification(`Reload failed: ${err.message}`);
    } finally {
      setReloading(false);
    }
  };

  const handleExecuteDeleteRule = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/firewall/rules/${deleteTarget.number}`, { method: 'DELETE' });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to delete rule');
      if (showNotification) showNotification(`Rule #${deleteTarget.number} removed.`);
      setDeleteTarget(null);
      setDeleteStep(1);
      await fetchFirewall();
    } catch (err) {
      if (showNotification) showNotification(`Delete failed: ${err.message}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAddRule = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const from = newRule.fromType === 'custom' && newRule.fromIp.trim() ? newRule.fromIp.trim() : 'Anywhere';
      const res = await fetch('/api/firewall/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          port: newRule.port,
          proto: newRule.proto,
          action: newRule.action,
          from,
          comment: newRule.comment
        })
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to add rule');
      if (showNotification) showNotification(`Rule for port ${newRule.port} created successfully!`);
      setIsModalOpen(false);
      setNewRule({
        port: '80',
        proto: 'tcp',
        action: 'allow',
        fromType: 'anywhere',
        fromIp: '',
        comment: 'Web HTTP Traffic'
      });
      await fetchFirewall();
    } catch (err) {
      if (showNotification) showNotification(`Failed: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickSocketRule = async (socket, action) => {
    const busyKey = `${socket.port}-${action}`;
    setQuickBusyKey(busyKey);
    try {
      const res = await fetch('/api/firewall/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          port: String(socket.port),
          proto: 'tcp',
          action,
          from: 'Anywhere',
          comment: action === 'deny' ? `Block ${socket.process}` : `${socket.process} Service`
        })
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || `Failed to ${action} port ${socket.port}`);
      if (showNotification) {
        showNotification(`Port ${socket.port} (${socket.process}) marked ${action.toUpperCase()}.`);
      }
      await fetchFirewall();
    } catch (err) {
      if (showNotification) showNotification(`Quick rule failed: ${err.message}`);
    } finally {
      setQuickBusyKey(null);
    }
  };

  const applyPreset = (preset) => {
    setNewRule({
      port: preset.port,
      proto: preset.proto || 'tcp',
      action: preset.action || 'allow',
      fromType: preset.fromType || 'anywhere',
      fromIp: preset.fromIp || '',
      comment: preset.comment || ''
    });
  };

  const presets = [
    { label: 'HTTP (80)', port: '80', proto: 'tcp', action: 'allow', comment: 'Nginx HTTP Web' },
    { label: 'HTTPS (443)', port: '443', proto: 'tcp', action: 'allow', comment: 'Nginx HTTPS SSL' },
    { label: 'SSH (22)', port: '22', proto: 'tcp', action: 'limit', comment: 'Rate-Limited SSH' },
    { label: 'PostgreSQL (5432)', port: '5432', proto: 'tcp', action: 'allow', comment: 'PostgreSQL Database' },
    { label: 'MySQL (3306)', port: '3306', proto: 'tcp', action: 'allow', comment: 'MySQL DB' },
    { label: 'Redis (6379)', port: '6379', proto: 'tcp', action: 'allow', comment: 'Redis In-Memory Cache' },
    { label: 'Node App (3000)', port: '3000', proto: 'tcp', action: 'allow', comment: 'Node.js Web Server' },
  ];

  const rules = data?.rules || [];
  const listening = data?.listeningPorts || [];
  const audit = data?.securityAudit || {};
  const isUfwActive = !!data?.active;
  const scoreVal = audit.overallScore ?? 70;

  // Exact checks matching backend sshManager.js scoring
  const auditChecks = useMemo(() => ([
    {
      label: 'UFW Firewall Enforced',
      pts: '+25',
      passed: isUfwActive,
      detail: isUfwActive ? 'Active packet filtering' : 'Enable UFW shield to protect host'
    },
    {
      label: 'SSH Root Login Policy',
      pts: '+10',
      passed: !!audit.sshRootLogin?.includes('Safe'),
      detail: audit.sshRootLogin || 'Permitted'
    },
    {
      label: 'SSH Password Auth',
      pts: '+10',
      passed: !!audit.sshPasswordAuth?.includes('Disabled'),
      detail: audit.sshPasswordAuth || 'Enabled'
    },
    {
      label: 'Fail2ban Intrusion Jail',
      pts: '+10',
      passed: !!audit.fail2banActive,
      detail: audit.fail2banActive ? 'Active Service' : 'Not installed'
    },
    {
      label: 'Database Port Isolation',
      pts: '-20 if open',
      passed: !(audit.publicDatabases?.length > 0),
      detail: audit.publicDatabases?.length > 0
        ? `Public: ${audit.publicDatabases.map(d => d.port).join(', ')}`
        : 'All DBs shielded'
    }
  ]), [isUfwActive, audit]);

  const exposedCount = useMemo(
    () => listening.filter(s => !s.isLocalhost && !s.isProtected).length,
    [listening]
  );

  const filteredRules = rules.filter(r => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      r.to.toLowerCase().includes(q) ||
      r.from.toLowerCase().includes(q) ||
      (r.comment && r.comment.toLowerCase().includes(q));

    if (actionFilter === 'all') return matchesSearch;
    if (actionFilter === 'allow') return matchesSearch && r.action.includes('ALLOW');
    if (actionFilter === 'deny') return matchesSearch && r.action.includes('DENY');
    if (actionFilter === 'limit') return matchesSearch && r.action.includes('LIMIT');
    return matchesSearch;
  });

  const filteredSockets = listening.filter(s => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      String(s.port).includes(q) ||
      (s.process && s.process.toLowerCase().includes(q)) ||
      (s.host && s.host.toLowerCase().includes(q))
    );
  });

  const handleSwitchTab = (tab) => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

  const handleSearchChange = (val) => {
    setSearch(val);
    setCurrentPage(1);
  };

  const handleActionFilterChange = (f) => {
    setActionFilter(f);
    setCurrentPage(1);
  };

  const rulesTotalPages = Math.max(1, Math.ceil(filteredRules.length / itemsPerPage));
  const safeRulesPage = Math.min(currentPage, rulesTotalPages);
  const paginatedRules = filteredRules.slice((safeRulesPage - 1) * itemsPerPage, safeRulesPage * itemsPerPage);

  const socketsTotalPages = Math.max(1, Math.ceil(filteredSockets.length / itemsPerPage));
  const safeSocketsPage = Math.min(currentPage, socketsTotalPages);
  const paginatedSockets = filteredSockets.slice((safeSocketsPage - 1) * itemsPerPage, safeSocketsPage * itemsPerPage);

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center shadow-sm">
        <Activity className="animate-spin mx-auto mb-3 text-indigo-600 dark:text-indigo-400" size={32} />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">Auditing VPS firewall & port matrix...</p>
        <p className="text-xs text-slate-400 mt-1">Inspecting UFW status, listening sockets, and SSH security policies</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Compact SaaS Page Header */}
      <div className="-mt-3 sm:-mt-4 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              {isUfwActive
                ? <ShieldCheck size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                : <ShieldAlert size={18} className="text-rose-600 dark:text-rose-400 shrink-0" />
              }
              Firewall & Port Security
            </h2>
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
              isUfwActive
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${isUfwActive ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
              {isUfwActive ? 'UFW Active' : 'UFW Inactive'}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Default Inbound: <strong className="text-slate-700 dark:text-slate-200 uppercase font-mono">{data?.defaultIncoming || 'deny'}</strong> • Outbound: <strong className="text-slate-700 dark:text-slate-200 uppercase font-mono">{data?.defaultOutgoing || 'allow'}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2 w-full lg:w-auto flex-wrap">
          <button
            onClick={() => fetchFirewall(true)}
            disabled={refreshing || loading}
            title="Refresh port scan and firewall audit"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-all disabled:opacity-50"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin text-indigo-500' : 'text-slate-500 dark:text-slate-400'} />
            <span>Scan</span>
          </button>

          <button
            onClick={handleReload}
            disabled={reloading || !isUfwActive}
            title="Reload UFW packet filter tables"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-all disabled:opacity-40"
          >
            <Layers size={13} className={reloading ? 'animate-spin text-indigo-500' : 'text-slate-500 dark:text-slate-400'} />
            <span>Reload</span>
          </button>

          <button
            onClick={() => setToggleConfirmOpen(true)}
            disabled={toggling}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-sm ${
              isUfwActive
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/80 hover:bg-rose-100 dark:hover:bg-rose-900/60'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/20'
            }`}
          >
            <Power size={13} />
            <span>{isUfwActive ? 'Disable UFW' : 'Enable UFW'}</span>
          </button>

          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-500/20 ml-auto lg:ml-0"
          >
            <Plus size={15} />
            <span>Add Rule</span>
          </button>
        </div>
      </div>

      {/* 2. Compact Audit Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Card 1: Score + Actionable Breakdown Toggle */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center text-xs font-extrabold border ${
                scoreVal >= 80
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
              }`}>
                {scoreVal}%
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                  Security Score
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {scoreVal >= 80 ? 'Hardened Defense' : 'Needs Hardening'}
                </span>
              </div>
            </div>

            <button
              onClick={() => setShowBreakdown(v => !v)}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              title="Toggle score check details"
            >
              <span>Checks</span>
              {showBreakdown ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            </button>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${scoreVal >= 80 ? 'bg-emerald-500' : 'bg-amber-500'}`}
              style={{ width: `${scoreVal}%` }}
            />
          </div>
        </div>

        {/* Card 2: SSH Access */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
              SSH Policy (Port 22)
            </span>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold border ${
                audit.sshRootLogin?.includes('Safe')
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
              }`}>
                Root: {audit.sshRootLogin || 'Permitted'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Password Auth: <strong className="font-mono text-slate-700 dark:text-slate-300">{audit.sshPasswordAuth || 'Enabled'}</strong>
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <Key size={16} />
          </div>
        </div>

        {/* Card 3: Database Exposure */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
              Database Exposure
            </span>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-bold">
              {audit.publicDatabases?.length > 0 ? (
                <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <AlertTriangle size={14} className="shrink-0" />
                  {audit.publicDatabases.length} Public DB Socket{audit.publicDatabases.length > 1 ? 's' : ''}
                </span>
              ) : (
                <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 size={14} className="shrink-0" />
                  Databases Shielded
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
              {audit.publicDatabases?.length > 0
                ? `Open: ${audit.publicDatabases.map(d => d.port).join(', ')}`
                : 'No DB ports exposed to 0.0.0.0'}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200/70 dark:border-sky-800/60 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
            <Server size={16} />
          </div>
        </div>

        {/* Card 4: Fail2ban */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
              Intrusion Defense
            </span>
            <div className="mt-1 flex items-center gap-1.5">
              <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold border ${
                audit.fail2banActive
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
              }`}>
                Fail2ban: {audit.fail2banActive ? 'Active' : 'Not Installed'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
              {audit.fail2banActive ? 'Auto-banning malicious probes' : 'Use LIMIT rule on SSH port 22'}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-violet-50 dark:bg-violet-950/50 border border-violet-200/70 dark:border-violet-800/60 flex items-center justify-center text-violet-600 dark:text-violet-400 shrink-0">
            <Lock size={16} />
          </div>
        </div>
      </div>

      {/* Expandable Actionable Score Breakdown */}
      {showBreakdown && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 shadow-sm animate-fadeIn">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Security Score Breakdown ({scoreVal}/100)
            </span>
            <button
              onClick={() => setShowBreakdown(false)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
            >
              <X size={14} />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {auditChecks.map((chk) => (
              <div
                key={chk.label}
                className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${
                  chk.passed
                    ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200/70 dark:border-emerald-800/50'
                    : 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/50'
                }`}
              >
                {chk.passed
                  ? <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  : <XCircle size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                }
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 dark:text-slate-200 text-[11px] leading-tight">
                    {chk.label}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {chk.detail} <span className="font-mono font-bold">({chk.pts})</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Toolbar: Tabs + Search + Filter */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 flex-wrap">
        <div className="flex bg-slate-100 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80">
          <button
            onClick={() => handleSwitchTab('rules')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'rules'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Shield size={13} />
            <span>Firewall Rules ({rules.length})</span>
          </button>

          <button
            onClick={() => handleSwitchTab('sockets')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'sockets'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Activity size={13} />
            <span>Listening Sockets ({listening.length})</span>
            {exposedCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                {exposedCount} open
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
          <div className="relative flex-1 sm:w-60">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={activeTab === 'rules' ? 'Search port, action, comment...' : 'Search port, process, IP...'}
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

          {activeTab === 'rules' && (
            <div className="flex bg-slate-100 dark:bg-slate-800/90 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700/80 text-xs">
              {['all', 'allow', 'deny', 'limit'].map((f) => (
                <button
                  key={f}
                  onClick={() => handleActionFilterChange(f)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold uppercase transition-all ${
                    actionFilter === f
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4A. TAB 1: ACTIVE FIREWALL RULES TABLE */}
      {activeTab === 'rules' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            {filteredRules.length === 0 ? (
              <div className="py-12 text-center flex flex-col items-center justify-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
                  <Shield size={22} />
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {search || actionFilter !== 'all' ? 'No Matching Firewall Rules' : 'No Firewall Rules Configured'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1 mb-4">
                  {search || actionFilter !== 'all'
                    ? 'Try clearing your search or action filter.'
                    : isUfwActive
                      ? 'All incoming traffic not explicitly permitted will be dropped by default.'
                      : 'The firewall is currently inactive. Inbound and outbound ports are directly reachable on the host.'}
                </p>

                {!search && actionFilter === 'all' && listening.length > 0 && (
                  <div className="mb-5 p-3.5 rounded-xl bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/80 max-w-md text-left flex items-start gap-3">
                    <Activity size={17} className="text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {listening.length} live network services are listening on this VPS
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                        Inspect open ports in Listening Sockets and allow or block them with 1 click.
                      </p>
                      <button
                        onClick={() => handleSwitchTab('sockets')}
                        className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                      >
                        <Activity size={12} />
                        <span>View {listening.length} Live Ports →</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 flex-wrap justify-center">
                  {(search || actionFilter !== 'all') ? (
                    <button
                      onClick={() => { handleSearchChange(''); handleActionFilterChange('all'); }}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                    >
                      Clear Filters
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => { applyPreset(presets[0]); setIsModalOpen(true); }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
                      >
                        Allow HTTP (80)
                      </button>
                      <button
                        onClick={() => { applyPreset(presets[2]); setIsModalOpen(true); }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                      >
                        Allow SSH (22)
                      </button>
                      <button
                        onClick={() => setIsModalOpen(true)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                      >
                        + Custom Rule
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[10px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Port / Target</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Source Scope</th>
                    <th className="py-3 px-4">Description / Comment</th>
                    <th className="py-3 px-4 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  {paginatedRules.map((rule) => {
                    const isAllow = rule.action.includes('ALLOW');
                    const isDeny = rule.action.includes('DENY');

                    return (
                      <tr key={rule.number} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors font-mono">
                        <td className="py-3 px-4 text-slate-500 dark:text-slate-400 font-bold">
                          {rule.number}
                        </td>

                        <td className="py-3 px-4">
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-extrabold text-slate-900 dark:text-white">
                              {rule.to}
                            </span>
                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                              rule.isV6
                                ? 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/70'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}>
                              {rule.isV6 ? 'IPv6' : 'IPv4'}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                            isAllow
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : (isDeny
                                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800')
                          }`}>
                            {rule.action}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {rule.from === 'Anywhere' || rule.from.includes('Anywhere') ? (
                            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-sans">
                              <Globe size={13} className="text-slate-500 dark:text-slate-400" />
                              Anywhere (Public)
                            </span>
                          ) : (
                            <span className="flex items-center gap-1.5 font-bold text-indigo-600 dark:text-indigo-400">
                              <Lock size={13} />
                              {rule.from}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 font-sans text-slate-600 dark:text-slate-300">
                          {rule.comment || '—'}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => { setDeleteTarget(rule); setDeleteStep(1); }}
                            title={`Delete rule #${rule.number}`}
                            className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <PaginationBar
            totalItems={filteredRules.length}
            currentPage={safeRulesPage}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={setItemsPerPage}
          />
        </div>
      )}

      {/* 4B. TAB 2: LIVE OPEN SOCKETS VS FIREWALL MATRIX */}
      {activeTab === 'sockets' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            {filteredSockets.length === 0 ? (
              <div className="py-12 text-center text-slate-500 dark:text-slate-400 text-xs flex flex-col items-center justify-center">
                <Activity size={24} className="text-slate-400 mb-2" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  {search ? `No open sockets matching "${search}"` : 'No listening sockets discovered on host.'}
                </p>
                {search && (
                  <button
                    onClick={() => handleSearchChange('')}
                    className="mt-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold hover:underline"
                  >
                    Clear search filter
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[10px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold">
                    <th className="py-3 px-4">Port</th>
                    <th className="py-3 px-4">Process / Daemon</th>
                    <th className="py-3 px-4">PID</th>
                    <th className="py-3 px-4">Bind Interface</th>
                    <th className="py-3 px-4">Exposure & Protection</th>
                    <th className="py-3 px-4 text-right">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs font-mono">
                  {paginatedSockets.map((socket, idx) => {
                    const isExposed = !socket.isLocalhost && !socket.isProtected;
                    const busyAllow = quickBusyKey === `${socket.port}-allow`;
                    const busyDeny = quickBusyKey === `${socket.port}-deny`;

                    return (
                      <tr
                        key={`${socket.port}-${socket.process}-${idx}`}
                        className={`transition-colors ${
                          isExposed
                            ? 'bg-rose-50/75 dark:bg-rose-950/25 hover:bg-rose-100/70 dark:hover:bg-rose-950/40'
                            : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                        }`}
                      >
                        <td className={`py-3 px-4 ${isExposed ? 'shadow-[inset_3px_0_0_#f43f5e]' : ''}`}>
                          <strong className={`font-extrabold text-sm ${isExposed ? 'text-rose-900 dark:text-rose-200' : 'text-slate-900 dark:text-white'}`}>
                            {socket.port}
                          </strong>
                        </td>

                        <td className="py-3 px-4">
                          <span className={`font-bold ${isExposed ? 'text-rose-900 dark:text-rose-200' : 'text-slate-800 dark:text-slate-200'}`}>
                            {socket.process}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                          {socket.pid || '—'}
                        </td>

                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                          {socket.host}
                        </td>

                        <td className="py-3 px-4 font-sans">
                          {socket.isLocalhost ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                              <Lock size={11} />
                              Localhost Only (Safe)
                            </span>
                          ) : socket.isProtected ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <ShieldCheck size={11} />
                              Firewall Allowed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                              <AlertTriangle size={11} />
                              Exposed (0.0.0.0)
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right font-sans whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <button
                              onClick={() => handleQuickSocketRule(socket, 'allow')}
                              disabled={!!quickBusyKey}
                              title={`Allow port ${socket.port} in UFW`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors disabled:opacity-50"
                            >
                              {busyAllow ? <RefreshCw size={11} className="animate-spin" /> : <Check size={11} />}
                              <span>Allow</span>
                            </button>

                            <button
                              onClick={() => handleQuickSocketRule(socket, 'deny')}
                              disabled={!!quickBusyKey}
                              title={`Block port ${socket.port} in UFW`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors disabled:opacity-50"
                            >
                              {busyDeny ? <RefreshCw size={11} className="animate-spin" /> : <Ban size={11} />}
                              <span>Deny</span>
                            </button>

                            <button
                              onClick={() => {
                                setNewRule({
                                  port: String(socket.port),
                                  proto: 'tcp',
                                  action: 'allow',
                                  fromType: 'custom',
                                  fromIp: '',
                                  comment: `${socket.process} Restricted`
                                });
                                setIsModalOpen(true);
                              }}
                              title="Configure custom IP/CIDR rule"
                              className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                            >
                              <SlidersHorizontal size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <PaginationBar
            totalItems={filteredSockets.length}
            currentPage={safeSocketsPage}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={setItemsPerPage}
          />
        </div>
      )}

      {/* 5. ADD FIREWALL RULE MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                  <Shield size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Add Firewall Rule (UFW)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Permit, deny, or rate-limit packet ingress on host ports
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleAddRule} className="p-5 flex flex-col gap-4">
              <div>
                <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-400 dark:text-slate-500 mb-1.5">
                  Common Presets
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((p) => (
                    <button
                      type="button"
                      key={p.label}
                      onClick={() => applyPreset(p)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                        newRule.port === p.port
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-400 dark:text-slate-500 mb-1">
                    Port / Port Range
                  </label>
                  <input
                    type="text"
                    required
                    value={newRule.port}
                    onChange={(e) => setNewRule({ ...newRule, port: e.target.value })}
                    placeholder="e.g. 5432 or 8000:8100"
                    className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-400 dark:text-slate-500 mb-1">
                    Protocol
                  </label>
                  <select
                    value={newRule.proto}
                    onChange={(e) => setNewRule({ ...newRule, proto: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="tcp">TCP (Standard Web & DB)</option>
                    <option value="udp">UDP (DNS / Streaming)</option>
                    <option value="any">Both TCP & UDP</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-400 dark:text-slate-500 mb-1">
                  Firewall Action
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewRule({ ...newRule, action: 'allow' })}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold text-center transition-all ${
                      newRule.action === 'allow'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-500'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    ALLOW
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewRule({ ...newRule, action: 'deny' })}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold text-center transition-all ${
                      newRule.action === 'deny'
                        ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-500'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    DENY
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewRule({ ...newRule, action: 'limit' })}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold text-center transition-all ${
                      newRule.action === 'limit'
                        ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-500'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    LIMIT (Brute-Force)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-400 dark:text-slate-500 mb-1">
                  Source Scope (Who Can Access?)
                </label>
                <div className="flex items-center gap-4 mb-2">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="radio"
                      name="fromType"
                      checked={newRule.fromType === 'anywhere'}
                      onChange={() => setNewRule({ ...newRule, fromType: 'anywhere' })}
                      className="text-indigo-600"
                    />
                    <span>Anywhere (Public 0.0.0.0/0)</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="radio"
                      name="fromType"
                      checked={newRule.fromType === 'custom'}
                      onChange={() => setNewRule({ ...newRule, fromType: 'custom' })}
                      className="text-indigo-600"
                    />
                    <span>Specific IP / CIDR</span>
                  </label>
                </div>

                {newRule.fromType === 'custom' && (
                  <input
                    type="text"
                    required
                    value={newRule.fromIp}
                    onChange={(e) => setNewRule({ ...newRule, fromIp: e.target.value })}
                    placeholder="e.g. 124.123.179.63 or 192.168.1.0/24"
                    className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-400 dark:text-slate-500 mb-1">
                  Description / Note
                </label>
                <input
                  type="text"
                  value={newRule.comment}
                  onChange={(e) => setNewRule({ ...newRule, comment: e.target.value })}
                  placeholder="e.g. Web Edge Reverse Proxy"
                  className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 mt-1">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-500/20 disabled:opacity-50"
                >
                  {submitting ? 'Applying Rule...' : 'Save & Enforce Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. UFW TOGGLE CONFIRMATION MODAL */}
      {toggleConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                isUfwActive
                  ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-900 text-emerald-600 dark:text-emerald-400'
              }`}>
                <Power size={17} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isUfwActive ? 'Disable UFW Firewall?' : 'Enable UFW Firewall?'}
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isUfwActive ? 'Packet filtering will be paused' : 'Default inbound traffic will be filtered'}
                </span>
              </div>
            </div>

            {isUfwActive ? (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl text-xs text-rose-800 dark:text-rose-300 flex items-start gap-2.5 leading-relaxed">
                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <span>
                  Disabling the firewall will expose all listening host ports directly to external traffic.
                </span>
              </div>
            ) : (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5 leading-relaxed">
                <ShieldCheck size={16} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span>
                  NovaClouds will automatically allow <strong>SSH port 22</strong> before activating UFW so you will not lose server access.
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setToggleConfirmOpen(false)}
                disabled={toggling}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmToggle}
                disabled={toggling}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white shadow-sm transition disabled:opacity-50 ${
                  isUfwActive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {toggling ? 'Applying...' : isUfwActive ? 'Confirm Disable UFW' : 'Enable Firewall Shield'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. 2-STEP RULE DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <Trash2 size={17} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {deleteStep === 1 ? `Delete Firewall Rule #${deleteTarget.number}` : 'Final Confirmation: Delete Rule'}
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
                  Review the firewall rule you are about to remove:
                </p>
                <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono space-y-1">
                  <div><span className="text-slate-400">Rule:</span> <strong className="text-slate-900 dark:text-white">#{deleteTarget.number}</strong></div>
                  <div><span className="text-slate-400">Target:</span> <strong className="text-slate-900 dark:text-white">{deleteTarget.to}</strong> ({deleteTarget.action})</div>
                  <div><span className="text-slate-400">Scope:</span> <span className="text-slate-700 dark:text-slate-300">{deleteTarget.from}</span></div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => { setDeleteTarget(null); setDeleteStep(1); }}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteStep(2)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 shadow-sm transition"
                  >
                    Proceed to Step 2 (1/2) →
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl text-xs text-rose-800 dark:text-rose-300 leading-relaxed flex items-start gap-2.5">
                  <AlertTriangle size={17} className="shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                  <div>
                    <strong className="block font-bold text-rose-900 dark:text-rose-200 mb-1">Immediate Effect:</strong>
                    Removing rule <strong>#{deleteTarget.number}</strong> ({deleteTarget.to} — {deleteTarget.action}) takes effect immediately in UFW.
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setDeleteStep(1)}
                    disabled={isDeleting}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition"
                  >
                    ← Back
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setDeleteTarget(null); setDeleteStep(1); }}
                      disabled={isDeleting}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={handleExecuteDeleteRule}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-sm transition disabled:opacity-50"
                    >
                      <Trash2 size={13} />
                      <span>{isDeleting ? 'Deleting...' : 'Confirm Delete (2/2)'}</span>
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
