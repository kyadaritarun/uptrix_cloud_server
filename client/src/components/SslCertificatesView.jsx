import React, { useState, useEffect } from 'react';
import {
  Lock,
  ShieldCheck,
  ShieldAlert,
  Globe,
  RefreshCw,
  Plus,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Key,
  FileText,
  Search,
  Filter,
  Activity,
  Layers,
  ArrowRight,
  Info,
  X,
  Server,
  Download,
  Trash2
} from 'lucide-react';

export default function SslCertificatesView({ vpsStatus, showNotification }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [deletingCert, setDeletingCert] = useState(null);
  const [deletingDomain, setDeletingDomain] = useState(null);
  const [activeTab, setActiveTab] = useState('certs'); // 'certs' | 'domains'
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all, valid, expiring, expired

  // Modal State for Issuing SSL
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [testingDns, setTestingDns] = useState(false);
  const [dnsTestResult, setDnsTestResult] = useState(null);
  const [targetDomain, setTargetDomain] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [forceRedirect, setForceRedirect] = useState(true);

  // Certificate Details Modal
  const [selectedCert, setSelectedCert] = useState(null);

  const fetchSsl = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/ssl');
      if (!res.ok) throw new Error('Failed to fetch SSL certificate telemetry');
      const json = await res.json();
      setData(json);
      if (isManual && showNotification) {
        showNotification('SSL certificates and domain matrix updated!');
      }
    } catch (err) {
      console.error('SSL fetch error:', err);
      if (showNotification) showNotification(`SSL error: ${err.message}`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchSsl();
  }, [vpsStatus?.connected, vpsStatus?.isDemo]);

  const handleRenewAll = async () => {
    if (!window.confirm('Renew all expiring Let’s Encrypt certificates on this host?')) return;
    setRenewing(true);
    try {
      const res = await fetch('/api/ssl/renew', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to renew certificates');
      if (showNotification) showNotification(resJson.message || 'Certificates renewed successfully!');
      await fetchSsl();
    } catch (err) {
      if (showNotification) showNotification(`Renewal failed: ${err.message}`);
    } finally {
      setRenewing(false);
    }
  };

  const handleRenewSingle = async (certName) => {
    if (!window.confirm(`Force-renew certificate for "${certName}"?`)) return;
    setRenewing(true);
    try {
      const res = await fetch('/api/ssl/renew', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ certName })
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to renew certificate');
      if (showNotification) showNotification(`Certificate "${certName}" renewed!`);
      await fetchSsl();
    } catch (err) {
      if (showNotification) showNotification(`Renewal failed: ${err.message}`);
    } finally {
      setRenewing(false);
    }
  };

  const handleDeleteCert = async (certName) => {
    const confirmDelete = window.confirm(
      `Step 1 of 2: Delete SSL certificate for "${certName}"?\n\n` +
      `This will revoke the certificate and revert Nginx configuration for this domain back to standard unencrypted HTTP.\n\n` +
      `Continue?`
    );
    if (!confirmDelete) return;

    const confirm2 = window.confirm(
      `Step 2 of 2: FINAL CONFIRMATION\n\n` +
      `Are you 100% sure you want to permanently revoke and delete the SSL certificate for "${certName}"?`
    );
    if (!confirm2) return;

    setDeletingCert(certName);
    try {
      const res = await fetch(`/api/ssl/certificates/${encodeURIComponent(certName)}`, {
        method: 'DELETE'
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to delete certificate');
      if (showNotification) showNotification(`SSL certificate for "${certName}" removed.`);
      await fetchSsl();
    } catch (err) {
      if (showNotification) showNotification(`Delete failed: ${err.message}`);
    } finally {
      setDeletingCert(null);
    }
  };

  const handleDeleteDomain = async (domain) => {
    const confirmDelete = window.confirm(
      `Step 1 of 2: Delete Nginx domain host for "${domain}"?\n\n` +
      `This will safely remove its virtual host configuration from Nginx and reload the web server.\n\n` +
      `Continue?`
    );
    if (!confirmDelete) return;

    const confirm2 = window.confirm(
      `Step 2 of 2: FINAL CONFIRMATION\n\n` +
      `Are you completely sure you want to permanently delete Nginx domain configuration for "${domain}"?`
    );
    if (!confirm2) return;

    setDeletingDomain(domain);
    try {
      const res = await fetch(`/api/ssl/domains/${encodeURIComponent(domain)}`, {
        method: 'DELETE'
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to delete domain configuration');
      if (showNotification) showNotification(`Domain configuration for "${domain}" removed successfully!`);
      await fetchSsl();
    } catch (err) {
      if (showNotification) showNotification(`Delete domain failed: ${err.message}`);
    } finally {
      setDeletingDomain(null);
    }
  };

  const handleTestDns = async () => {
    if (!targetDomain.trim()) {
      alert('Please enter a domain name first.');
      return;
    }
    setTestingDns(true);
    setDnsTestResult(null);
    try {
      const res = await fetch('/api/ssl/test-domain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: targetDomain.trim() })
      });
      const json = await res.json();
      setDnsTestResult(json);
    } catch (err) {
      setDnsTestResult({ success: false, output: err.message });
    } finally {
      setTestingDns(false);
    }
  };

  const handleIssueCert = async (e) => {
    e.preventDefault();
    if (!targetDomain.trim()) return;

    setSubmitting(true);
    try {
      const res = await fetch('/api/ssl/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: targetDomain.trim(),
          email: contactEmail.trim(),
          forceRedirect
        })
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to issue SSL certificate');
      if (showNotification) showNotification(`HTTPS successfully enabled for ${targetDomain}!`);
      setIsModalOpen(false);
      setTargetDomain('');
      setContactEmail('');
      setDnsTestResult(null);
      await fetchSsl();
    } catch (err) {
      if (showNotification) showNotification(`SSL Issue Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const openIssueModalForDomain = (dom) => {
    setTargetDomain(dom);
    setDnsTestResult(null);
    setIsModalOpen(true);
  };

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center shadow-sm">
        <Activity className="animate-spin mx-auto mb-3 text-indigo-600 dark:text-indigo-400" size={32} />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">Auditing SSL certificates & Nginx domains...</p>
        <p className="text-xs text-slate-400 mt-1">Inspecting Certbot Let’s Encrypt vaults, expiry timers, and HTTPS routes</p>
      </div>
    );
  }

  const certificates = data?.certificates || [];
  const domains = data?.domains || [];
  const stats = data?.stats || {};
  const certbotInstalled = Boolean(data?.certbotInstalled);
  const autoRenewActive = Boolean(data?.autoRenewActive);

  // Filter Certificates
  const filteredCerts = certificates.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.domains.some((d) => d.toLowerCase().includes(search.toLowerCase()));

    if (statusFilter === 'valid') return matchesSearch && !c.isExpired && c.daysRemaining > 14;
    if (statusFilter === 'expiring') return matchesSearch && !c.isExpired && c.daysRemaining <= 14;
    if (statusFilter === 'expired') return matchesSearch && c.isExpired;
    return matchesSearch;
  });

  // Filter Discovered Domains
  const filteredDomains = domains.filter((d) => {
    const matchesSearch = d.domain.toLowerCase().includes(search.toLowerCase());
    if (statusFilter === 'valid') return matchesSearch && d.hasSsl;
    if (statusFilter === 'expiring') return matchesSearch && d.status === 'expiring_soon';
    if (statusFilter === 'expired') return matchesSearch && d.status === 'expired';
    if (statusFilter === 'unsecured') return matchesSearch && !d.hasSsl;
    return matchesSearch;
  });

  const unsecuredDomains = domains.filter((d) => !d.hasSsl);

  return (
    <div className="flex flex-col gap-6">
      {/* 1. Master SSL Control Header */}
      <div className="-mt-3 sm:-mt-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-colors">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shadow-xs bg-gradient-to-br from-indigo-500/20 to-teal-500/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">
            <Lock size={20} />
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                SSL Certificates & HTTPS
              </h2>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                certbotInstalled
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${certbotInstalled ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                {certbotInstalled ? 'Certbot Engine Ready' : 'Certbot Standby'}
              </span>

              {autoRenewActive && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60">
                  <Clock size={10} /> Auto-Renew Active
                </span>
              )}
            </div>

            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Automated TLS certificate provisioning via Let’s Encrypt • Automatic Nginx HTTPS redirection
            </p>
          </div>
        </div>

        {/* Master Action Controls */}
        <div className="flex items-center gap-3 w-full md:w-auto flex-wrap">
          <button
            onClick={() => fetchSsl(true)}
            disabled={refreshing || loading}
            title="Scan certificates and domain bindings"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Scan / Refresh</span>
          </button>

          <button
            onClick={handleRenewAll}
            disabled={renewing || certificates.length === 0}
            title="Renew all Let’s Encrypt certificates"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
          >
            <Layers size={14} className={renewing ? 'animate-spin' : ''} />
            <span>Renew Expiring Certs</span>
          </button>

          <button
            onClick={() => {
              setTargetDomain('');
              setDnsTestResult(null);
              setIsModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-500/20 ml-auto md:ml-0"
          >
            <Plus size={15} />
            <span>Issue SSL Certificate</span>
          </button>
        </div>
      </div>

      {/* 2. SSL Diagnostic Cards (4 Metric Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Active Certificates */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Active Certificates
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center text-xs font-bold">
              {stats.validCerts || 0}
            </div>
          </div>
          <div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <span>{stats.validCerts || 0}</span>
              <span className="text-xs font-normal text-slate-400">/ {stats.totalCerts || 0} vaults</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {stats.expiredCerts > 0 ? `${stats.expiredCerts} expired certificates` : 'All installed certificates valid'}
            </p>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{
                width: `${stats.totalCerts ? Math.round((stats.validCerts / stats.totalCerts) * 100) : 100}%`
              }}
            />
          </div>
        </div>

        {/* Card 2: Domains HTTPS Coverage */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Domain HTTPS Coverage
            </span>
            <Globe size={16} className="text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <span>{stats.securedDomains || 0}</span>
              <span className="text-xs font-normal text-slate-400">/ {stats.totalDomains || 0} host domains</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {unsecuredDomains.length > 0
                ? `${unsecuredDomains.length} domains need HTTPS permissions`
                : '100% of discovered domains secured'}
            </p>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-500 transition-all duration-500"
              style={{
                width: `${stats.totalDomains ? Math.round((stats.securedDomains / stats.totalDomains) * 100) : 100}%`
              }}
            />
          </div>
        </div>

        {/* Card 3: Automated Renewal Daemon */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Auto-Renewal Service
            </span>
            <Clock size={16} className="text-sky-600 dark:text-sky-400" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Certbot Daemon:</span>
              <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                autoRenewActive
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
              }`}>
                {autoRenewActive ? 'Active (Twice Daily)' : 'Manual Only'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Checks certs &lt; 30 days and auto-renews silently
            </p>
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
            Systemd certbot.timer daemon
          </div>
        </div>

        {/* Card 4: Certificate Authority */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Certificate Authority
            </span>
            <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 dark:text-white">
              Let’s Encrypt ACME v2
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              ECDSA P-256 / RSA 2048-bit • Free 90-day certificates
            </p>
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
            ISRG Root X1 Cross-Signed
          </div>
        </div>
      </div>

      {/* 3. Section Switcher Tabs & Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 flex-wrap">
          {/* Tab Switcher */}
          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              onClick={() => setActiveTab('certs')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'certs'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Lock size={14} />
              <span>Installed Certificates ({certificates.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('domains')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'domains'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Globe size={14} />
              <span>Host Domains ({domains.length})</span>
              {unsecuredDomains.length > 0 && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-amber-500 text-white font-bold">
                  {unsecuredDomains.length} unshielded
                </span>
              )}
            </button>
          </div>

          {/* Search & Status Filter */}
          <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
            <div className="relative flex-1 sm:w-56">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder={activeTab === 'certs' ? "Filter certificates..." : "Filter domain names..."}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
              {['all', 'valid', activeTab === 'domains' ? 'unsecured' : 'expired'].map((f) => (
                <button
                  key={f}
                  onClick={() => setStatusFilter(f)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold uppercase transition-all ${
                    statusFilter === f
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4A. TAB 1: INSTALLED CERTIFICATES TABLE */}
        {activeTab === 'certs' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800/80">
            {filteredCerts.length === 0 ? (
              <div className="py-12 text-center flex flex-col items-center justify-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
                  <Lock size={22} />
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">No SSL Certificates Found</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1 mb-4">
                  {search
                    ? `No certificates matching "${search}".`
                    : 'Issue free Let’s Encrypt TLS certificates with 1 click for any domain on this VPS.'}
                </p>
                <button
                  onClick={() => setIsModalOpen(true)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
                >
                  <Plus size={14} className="inline mr-1" /> Issue Your First Certificate
                </button>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold">
                    <th className="py-3 px-4">Domain / Cert Name</th>
                    <th className="py-3 px-4">Status & Health</th>
                    <th className="py-3 px-4">Validity Countdown</th>
                    <th className="py-3 px-4">Key Type & Issuer</th>
                    <th className="py-3 px-4">HTTPS Target</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  {filteredCerts.map((cert) => {
                    const isExpiring = !cert.isExpired && cert.daysRemaining <= 14;
                    const isExpired = cert.isExpired;

                    return (
                      <tr key={cert.name} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-slate-900 dark:text-white font-mono text-xs">
                              {cert.name}
                            </span>
                            {cert.domains?.length > 1 && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 font-semibold border border-indigo-200 dark:border-indigo-800">
                                +{cert.domains.length - 1} SAN
                              </span>
                            )}
                          </div>
                          {cert.domains?.length > 1 && (
                            <div className="text-[11px] text-slate-400 truncate max-w-xs mt-0.5 font-mono">
                              {cert.domains.join(', ')}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          {isExpired ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                              <ShieldAlert size={11} />
                              Expired
                            </span>
                          ) : isExpiring ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              <AlertTriangle size={11} />
                              Expiring Soon ({cert.daysRemaining}d)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <ShieldCheck size={11} />
                              Secure & Active
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-800 dark:text-slate-200">
                            {isExpired ? 'Expired' : `${cert.daysRemaining} days remaining`}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                            Expires: {cert.expiryDate ? cert.expiryDate.split(' ')[0] : '—'}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{cert.keyType}</span>
                          <span className="text-slate-400 text-[11px] block">{cert.issuer}</span>
                        </td>

                        <td className="py-3 px-4">
                          <a
                            href={`https://${cert.primaryDomain}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-mono text-xs font-semibold"
                          >
                            <span>https://{cert.primaryDomain}</span>
                            <ExternalLink size={12} />
                          </a>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setSelectedCert(cert)}
                              title="Inspect certificate paths and serial number"
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                            >
                              Details
                            </button>
                            <button
                              onClick={() => handleRenewSingle(cert.name)}
                              title="Force renew this certificate"
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 transition-colors"
                            >
                              Renew
                            </button>
                            <button
                              onClick={() => handleDeleteCert(cert.name)}
                              disabled={deletingCert === cert.name}
                              title="Delete this SSL certificate"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                            >
                              <Trash2 size={13} className={deletingCert === cert.name ? 'animate-spin' : ''} />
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
        )}

        {/* 4B. TAB 2: DISCOVERED HOST DOMAINS & HTTPS PERMISSION */}
        {activeTab === 'domains' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800/80">
            {filteredDomains.length === 0 ? (
              <div className="py-12 text-center text-slate-500 dark:text-slate-400 text-xs flex flex-col items-center justify-center">
                <Globe size={24} className="text-slate-400 mb-2" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  {search ? `No host domains matching "${search}"` : 'No domains currently routed on this VPS.'}
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold">
                    <th className="py-3 px-4">Domain Name</th>
                    <th className="py-3 px-4">HTTPS Security Status</th>
                    <th className="py-3 px-4">Associated Certificate</th>
                    <th className="py-3 px-4">Validity</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs font-mono">
                  {filteredDomains.map((dom) => (
                    <tr key={dom.domain} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4">
                        <strong className="text-slate-900 dark:text-white font-extrabold text-sm">
                          {dom.domain}
                        </strong>
                      </td>

                      <td className="py-3 px-4">
                        {dom.hasSsl ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            <Lock size={11} />
                            HTTPS Enabled (Secure)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            <AlertTriangle size={11} />
                            HTTP Only (No SSL)
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                        {dom.certName ? (
                          <span className="text-indigo-600 dark:text-indigo-400 font-semibold">{dom.certName}</span>
                        ) : (
                          <span className="text-slate-400">None attached</span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        {dom.hasSsl ? (
                          <span className="text-slate-700 dark:text-slate-300">
                            {dom.daysRemaining} days left
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-sans text-xs">
                            Unencrypted traffic
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-sans">
                        {dom.hasSsl ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <a
                              href={`https://${dom.domain}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 transition-colors"
                            >
                              <span>Open HTTPS</span>
                              <ExternalLink size={12} />
                            </a>
                            {dom.certName && (
                              <button
                                onClick={() => handleDeleteCert(dom.certName)}
                                disabled={deletingCert === dom.certName}
                                title={`Revoke SSL certificate for ${dom.domain}`}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors disabled:opacity-50"
                              >
                                <Lock size={13} className={deletingCert === dom.certName ? 'animate-spin' : ''} />
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteDomain(dom.domain)}
                              disabled={deletingDomain === dom.domain}
                              title={`Delete Nginx domain config for ${dom.domain}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                            >
                              <Trash2 size={13} className={deletingDomain === dom.domain ? 'animate-spin' : ''} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openIssueModalForDomain(dom.domain)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
                            >
                              <Lock size={12} />
                              <span>Enable HTTPS</span>
                            </button>
                            <button
                              onClick={() => handleDeleteDomain(dom.domain)}
                              disabled={deletingDomain === dom.domain}
                              title={`Delete Nginx domain config for ${dom.domain}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                            >
                              <Trash2 size={13} className={deletingDomain === dom.domain ? 'animate-spin' : ''} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* 5. ISSUE SSL CERTIFICATE MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Lock size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Issue SSL Certificate & Enable HTTPS
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Free Let’s Encrypt certificate with automatic Nginx configuration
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
            <form onSubmit={handleIssueCert} className="p-5 sm:p-6 flex flex-col gap-4">
              {/* Domain Input */}
              <div>
                <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-400 dark:text-slate-500 mb-1">
                  Fully Qualified Domain Name (FQDN)
                </label>
                <input
                  type="text"
                  required
                  value={targetDomain}
                  onChange={(e) => setTargetDomain(e.target.value)}
                  placeholder="e.g. app.yourdomain.com or yourdomain.com"
                  className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />

                {/* Unsecured domains quick tags */}
                {unsecuredDomains.length > 0 && (
                  <div className="mt-2">
                    <span className="text-[10px] text-slate-400 block mb-1">Quick choose from discovered domains:</span>
                    <div className="flex flex-wrap gap-1">
                      {unsecuredDomains.slice(0, 4).map((d) => (
                        <button
                          type="button"
                          key={d.domain}
                          onClick={() => setTargetDomain(d.domain)}
                          className="px-2 py-0.5 rounded text-[11px] bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/50 dark:hover:text-indigo-400 text-slate-600 dark:text-slate-300 font-mono transition-colors"
                        >
                          {d.domain}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Email */}
              <div>
                <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-400 dark:text-slate-500 mb-1">
                  Email for Expiration Notices (Optional)
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="admin@yourdomain.com"
                  className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Force Redirect */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
                <input
                  type="checkbox"
                  id="forceRedirect"
                  checked={forceRedirect}
                  onChange={(e) => setForceRedirect(e.target.checked)}
                  className="mt-0.5 text-indigo-600 rounded"
                />
                <label htmlFor="forceRedirect" className="text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <strong className="block text-slate-900 dark:text-white font-semibold">
                    Enforce HTTPS Redirection (Recommended)
                  </strong>
                  Automatically redirect all insecure HTTP requests on port 80 to HTTPS (port 443) with an HTTP 301 Permanent Redirect.
                </label>
              </div>

              {/* Pre-flight DNS Test */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60">
                <div className="text-xs text-sky-800 dark:text-sky-300">
                  <span className="font-bold block">Pre-Check DNS Resolution</span>
                  <span className="text-[11px] text-sky-700/80 dark:text-sky-400/80">
                    Verify DNS A/CNAME record points to this VPS before requesting certificate.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleTestDns}
                  disabled={testingDns || !targetDomain.trim()}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white transition-colors disabled:opacity-50 shrink-0 ml-3"
                >
                  {testingDns ? 'Testing...' : 'Test DNS'}
                </button>
              </div>

              {dnsTestResult && (
                <div className={`p-3 rounded-xl text-xs font-mono border ${
                  dnsTestResult.success
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                }`}>
                  <div className="font-bold mb-1 flex items-center gap-1.5 font-sans">
                    {dnsTestResult.success ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                    {dnsTestResult.success ? 'DNS Pre-Check Succeeded!' : 'DNS Pre-Check Warning'}
                  </div>
                  <div className="text-[11px] truncate max-h-20 overflow-y-auto">
                    {dnsTestResult.output}
                  </div>
                </div>
              )}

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
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-all shadow-sm shadow-emerald-500/20 disabled:opacity-50 flex items-center gap-2"
                >
                  {submitting ? (
                    <>
                      <Activity size={14} className="animate-spin" />
                      <span>Provisioning SSL Certificate...</span>
                    </>
                  ) : (
                    <>
                      <Lock size={14} />
                      <span>Issue & Enable HTTPS</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. CERTIFICATE DETAILS MODAL */}
      {selectedCert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                  <Key size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Certificate Details
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {selectedCert.name}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedCert(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 sm:p-6 flex flex-col gap-3 text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Primary Domain</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white text-sm">{selectedCert.primaryDomain}</span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Subject Alternative Names (SAN)</span>
                <span className="font-mono text-slate-700 dark:text-slate-300">{selectedCert.domains?.join(', ')}</span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Serial Number</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400 text-[11px] truncate block">{selectedCert.serialNumber || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Key Architecture</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">{selectedCert.keyType}</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Fullchain Certificate Path</span>
                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 block bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border border-slate-200 dark:border-slate-800 break-all">
                  {selectedCert.certPath || '—'}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Private Key Path</span>
                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 block bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border border-slate-200 dark:border-slate-800 break-all">
                  {selectedCert.keyPath || '—'}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  onClick={() => setSelectedCert(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
