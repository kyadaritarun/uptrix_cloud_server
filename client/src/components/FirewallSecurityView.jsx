import React, { useState, useEffect } from 'react';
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
  Server, 
  Cpu, 
  Key, 
  Eye, 
  Search,
  Filter,
  Layers,
  Activity,
  Terminal,
  X
} from 'lucide-react';

export default function FirewallSecurityView({ vpsStatus, showNotification }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all'); // all, allow, deny, limit
  const [activeTab, setActiveTab] = useState('rules'); // 'rules' | 'sockets'

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [newRule, setNewRule] = useState({
    port: '80',
    proto: 'tcp',
    action: 'allow',
    fromType: 'anywhere', // 'anywhere' | 'custom'
    fromIp: '',
    comment: 'Web HTTP Traffic'
  });

  const fetchFirewall = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/firewall');
      if (!res.ok) throw new Error('Failed to fetch firewall data');
      const json = await res.json();
      setData(json);

      // If VPS has no active UFW rules yet but has active listening sockets,
      // default the view to the sockets tab on initial load so user sees open ports immediately
      if (!data && (json.rules?.length === 0) && (json.listeningPorts?.length > 0)) {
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

  const handleToggle = async () => {
    if (!data) return;
    const targetState = !data.active;
    if (targetState) {
      const confirmOn = window.confirm(
        'Enable UFW Firewall?\n\nNovaClouds will automatically ensure SSH port 22 is allowed so you will not lose SSH connectivity.'
      );
      if (!confirmOn) return;
    } else {
      const confirmOff = window.confirm(
        'Warning: Disabling the firewall will expose all listening ports directly to the internet. Continue?'
      );
      if (!confirmOff) return;
    }

    setToggling(true);
    try {
      const res = await fetch('/api/firewall/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enable: targetState })
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to toggle firewall');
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

  const handleDeleteRule = async (ruleNumber) => {
    if (!window.confirm(`Step 1 of 2: Delete firewall rule #${ruleNumber}?`)) return;
    if (!window.confirm(`Step 2 of 2: FINAL CONFIRMATION: Are you sure you want to remove rule #${ruleNumber}?`)) return;
    try {
      const res = await fetch(`/api/firewall/rules/${ruleNumber}`, { method: 'DELETE' });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to delete rule');
      if (showNotification) showNotification(`Rule #${ruleNumber} removed.`);
      await fetchFirewall();
    } catch (err) {
      if (showNotification) showNotification(`Delete failed: ${err.message}`);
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

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center shadow-sm">
        <Activity className="animate-spin mx-auto mb-3 text-indigo-600 dark:text-indigo-400" size={32} />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">Auditing VPS firewall & port matrix...</p>
        <p className="text-xs text-slate-400 mt-1">Inspecting UFW status, listening sockets, and SSH security policies</p>
      </div>
    );
  }

  const rules = data?.rules || [];
  const listening = data?.listeningPorts || [];
  const audit = data?.securityAudit || {};
  const isUfwActive = !!data?.active;

  const filteredRules = rules.filter(r => {
    const matchesSearch = 
      r.to.toLowerCase().includes(search.toLowerCase()) ||
      r.from.toLowerCase().includes(search.toLowerCase()) ||
      r.comment.toLowerCase().includes(search.toLowerCase());
    
    if (actionFilter === 'all') return matchesSearch;
    if (actionFilter === 'allow') return matchesSearch && r.action.includes('ALLOW');
    if (actionFilter === 'deny') return matchesSearch && r.action.includes('DENY');
    if (actionFilter === 'limit') return matchesSearch && r.action.includes('LIMIT');
    return matchesSearch;
  });

  const filteredSockets = listening.filter(s => {
    if (!search) return true;
    const q = search.toLowerCase();
    return String(s.port).includes(q) ||
      (s.process && s.process.toLowerCase().includes(q)) ||
      (s.host && s.host.toLowerCase().includes(q));
  });

  return (
    <div className="flex flex-col gap-6">
      {/* 1. Master Firewall Control Header */}
      <div className="-mt-3 sm:-mt-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-colors">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-xs transition-all ${
            isUfwActive 
              ? 'bg-gradient-to-br from-emerald-500/20 to-teal-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
              : 'bg-gradient-to-br from-rose-500/20 to-amber-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30'
          }`}>
            {isUfwActive ? <ShieldCheck size={20} /> : <ShieldAlert size={20} />}
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                Firewall & Port Security
              </h2>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                isUfwActive 
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${isUfwActive ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                {isUfwActive ? 'UFW Active (Enforcing)' : 'UFW Inactive (Ports Open)'}
              </span>
            </div>

            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Kernel packet filtering rules • Default Inbound: <strong className="text-slate-800 dark:text-slate-200 uppercase font-mono">{data?.defaultIncoming || 'deny'}</strong> • Outbound: <strong className="text-slate-800 dark:text-slate-200 uppercase font-mono">{data?.defaultOutgoing || 'allow'}</strong>
            </p>
          </div>
        </div>

        {/* Master Action Controls */}
        <div className="flex items-center gap-3 w-full md:w-auto flex-wrap">
          <button
            onClick={() => fetchFirewall(true)}
            disabled={refreshing || loading}
            title="Refresh port scan and firewall audit"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Scan / Refresh</span>
          </button>

          <button
            onClick={handleReload}
            disabled={reloading || !isUfwActive}
            title="Reload UFW packet filter tables"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
          >
            <Layers size={14} className={reloading ? 'animate-spin' : ''} />
            <span>Reload UFW</span>
          </button>

          <button
            onClick={handleToggle}
            disabled={toggling}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-xs ${
              isUfwActive
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/80 hover:bg-rose-100 dark:hover:bg-rose-900/60'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/20'
            }`}
          >
            <Power size={14} className={toggling ? 'animate-spin' : ''} />
            <span>{isUfwActive ? 'Disable Firewall' : 'Enable Firewall Shield'}</span>
          </button>

          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-500/20 ml-auto md:ml-0"
          >
            <Plus size={15} />
            <span>Add Firewall Rule</span>
          </button>
        </div>
      </div>

      {/* 2. Security Hardening Audit Matrix (4 Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Overall Security Health Score */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Host Security Score
            </span>
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold ${
              audit.overallScore >= 80 
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
            }`}>
              {audit.overallScore || 70}%
            </div>
          </div>
          <div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-white">
              {audit.overallScore >= 80 ? 'Hardened Defense' : 'Needs Optimization'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isUfwActive ? 'Packet inspection enforced' : 'Enable UFW to block unlisted ports'}
            </p>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div 
              className={`h-full rounded-full transition-all duration-500 ${audit.overallScore >= 80 ? 'bg-emerald-500' : 'bg-amber-500'}`}
              style={{ width: `${audit.overallScore || 70}%` }}
            />
          </div>
        </div>

        {/* Card 2: SSH Remote Access Policy */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              SSH Access Hardening
            </span>
            <Key size={16} className="text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Root Login:</span>
              <span className={`text-xs px-2 py-0.5 rounded-full font-mono font-semibold ${
                audit.sshRootLogin?.includes('Safe')
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
              }`}>
                {audit.sshRootLogin || 'Permitted'}
              </span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
              <span>Password Auth:</span>
              <strong className="text-slate-800 dark:text-slate-200 font-mono">{audit.sshPasswordAuth || 'Enabled'}</strong>
            </div>
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
            Port 22 SSH daemon policy
          </div>
        </div>

        {/* Card 3: Database Isolation */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Database Exposure
            </span>
            <Server size={16} className="text-sky-600 dark:text-sky-400" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              {audit.publicDatabases?.length > 0 ? (
                <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <AlertTriangle size={15} />
                  Public DB Sockets ({audit.publicDatabases.length})
                </span>
              ) : (
                <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 size={15} />
                  Databases Shielded
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {audit.publicDatabases?.length > 0
                ? `Port ${audit.publicDatabases.map(d => d.port).join(', ')} listening on 0.0.0.0`
                : 'No databases exposed directly to public internet'}
            </p>
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
            Postgres / MySQL / Mongo audit
          </div>
        </div>

        {/* Card 4: Fail2ban Intrusion Defense */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Brute-Force Jail
            </span>
            <Lock size={16} className="text-purple-600 dark:text-purple-400" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Fail2ban:</span>
              <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                audit.fail2banActive 
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
              }`}>
                {audit.fail2banActive ? 'Active Service' : 'Not Installed'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {audit.fail2banActive ? 'Automated IP bans for malicious probes' : 'Use UFW LIMIT rules on port 22'}
            </p>
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
            Automated jail intrusion tracker
          </div>
        </div>
      </div>

      {/* 3. Section Switcher Tabs & Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 flex-wrap">
          {/* Tab Switcher */}
          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              onClick={() => setActiveTab('rules')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'rules'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Shield size={14} />
              <span>Active Firewall Rules ({rules.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('sockets')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'sockets'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Activity size={14} />
              <span>Live Listening Sockets ({listening.length})</span>
            </button>
          </div>

          {/* Search & Action Filter (Available for both tabs) */}
          <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
            <div className="relative flex-1 sm:w-56">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder={activeTab === 'rules' ? "Filter rules by port/action/comment..." : "Filter sockets by port/process/IP..."}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {activeTab === 'rules' && (
              <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
                {['all', 'allow', 'deny', 'limit'].map((f) => (
                  <button
                    key={f}
                    onClick={() => setActionFilter(f)}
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
          <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800/80">
            {filteredRules.length === 0 ? (
              <div className="py-12 text-center flex flex-col items-center justify-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
                  <Shield size={22} />
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">No Firewall Rules Configured</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1 mb-4">
                  {isUfwActive 
                    ? 'All incoming traffic not explicitly permitted will be dropped by default.'
                    : 'The firewall is currently inactive. Inbound and outbound ports are directly reachable on the host.'}
                </p>

                {listening.length > 0 && (
                  <div className="mb-5 p-3.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/80 max-w-md text-left flex items-start gap-3 shadow-xs">
                    <Activity size={17} className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                        {listening.length} live network services are listening on this VPS
                      </p>
                      <p className="text-[11px] text-indigo-700/80 dark:text-indigo-400/90 mt-0.5">
                        Your server has {listening.length} active sockets (SSH, Nginx, PostgreSQL, Redis, etc.). View them under the Live Listening Sockets tab to inspect ports or generate rules with 1 click.
                      </p>
                      <button
                        onClick={() => setActiveTab('sockets')}
                        className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs transition-colors"
                      >
                        <Activity size={13} />
                        <span>View {listening.length} Live Open Ports →</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 flex-wrap justify-center">
                  <button
                    onClick={() => {
                      applyPreset(presets[0]); // HTTP
                      setIsModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
                  >
                    Allow HTTP (80)
                  </button>
                  <button
                    onClick={() => {
                      applyPreset(presets[2]); // SSH
                      setIsModalOpen(true);
                    }}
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
                </div>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Port / Target</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Source Scope</th>
                    <th className="py-3 px-4">Description / Comment</th>
                    <th className="py-3 px-4 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  {filteredRules.map((rule) => {
                    const isAllow = rule.action.includes('ALLOW');
                    const isDeny = rule.action.includes('DENY');
                    const isLimit = rule.action.includes('LIMIT');

                    return (
                      <tr key={rule.number} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors font-mono">
                        <td className="py-3 px-4 text-slate-400 font-bold">
                          {rule.number}
                        </td>

                        <td className="py-3 px-4">
                          <span className="font-extrabold text-slate-900 dark:text-white">
                            {rule.to}
                          </span>
                          {rule.isV6 && (
                            <span className="ml-1.5 text-[9px] px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                              IPv6
                            </span>
                          )}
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
                            <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                              <Globe size={13} className="text-slate-400" />
                              Anywhere (Public)
                            </span>
                          ) : (
                            <span className="flex items-center gap-1.5 font-bold text-indigo-600 dark:text-indigo-400">
                              <Lock size={13} />
                              {rule.from}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 font-sans text-slate-600 dark:text-slate-400">
                          {rule.comment || '—'}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => handleDeleteRule(rule.number)}
                            title={`Delete rule #${rule.number}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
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
        )}

        {/* 4B. TAB 2: LIVE OPEN SOCKETS VS FIREWALL MATRIX */}
        {activeTab === 'sockets' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800/80">
            {filteredSockets.length === 0 ? (
              <div className="py-12 text-center text-slate-500 dark:text-slate-400 text-xs flex flex-col items-center justify-center">
                <Activity size={24} className="text-slate-400 mb-2" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  {search ? `No open sockets matching "${search}"` : 'No listening sockets discovered on host.'}
                </p>
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="mt-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold hover:underline"
                  >
                    Clear search filter
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold">
                    <th className="py-3 px-4">Port</th>
                    <th className="py-3 px-4">Process / Daemon</th>
                    <th className="py-3 px-4">PID</th>
                    <th className="py-3 px-4">Bind Interface</th>
                    <th className="py-3 px-4">Exposure & Protection</th>
                    <th className="py-3 px-4 text-right">Rule Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs font-mono">
                  {filteredSockets.map((socket, idx) => (
                  <tr key={`${socket.port}-${socket.process}-${idx}`} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4">
                      <strong className="text-slate-900 dark:text-white font-extrabold text-sm">
                        {socket.port}
                      </strong>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {socket.process}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                      {socket.pid || '—'}
                    </td>

                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                      {socket.host}
                    </td>

                    <td className="py-3 px-4">
                      {socket.isLocalhost ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                          <Lock size={11} />
                          Localhost Only (Safe)
                        </span>
                      ) : (socket.isProtected ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <ShieldCheck size={11} />
                          Firewall Allowed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          <AlertTriangle size={11} />
                          Exposed to Public (0.0.0.0)
                        </span>
                      ))}
                    </td>

                    <td className="py-3 px-4 text-right font-sans">
                      <button
                        onClick={() => {
                          setNewRule({
                            port: String(socket.port),
                            proto: 'tcp',
                            action: 'allow',
                            fromType: 'anywhere',
                            fromIp: '',
                            comment: `${socket.process} Service`
                          });
                          setIsModalOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 transition-colors"
                      >
                        Create Rule
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      </div>

      {/* 5. ADD FIREWALL RULE MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                  <Shield size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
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
                <X size={18} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleAddRule} className="p-5 sm:p-6 flex flex-col gap-4">
              {/* Presets */}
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

              {/* Port & Protocol */}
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

              {/* Action Selection */}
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

              {/* Source IP Scope */}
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
                    className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 animate-fadeIn"
                  />
                )}
              </div>

              {/* Comment */}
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

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 mt-2">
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
    </div>
  );
}
