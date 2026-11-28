import React, { useState, useEffect, useMemo } from 'react';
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
  Search,
  Activity,
  Layers,
  X,
  Trash2,
  Eye,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

function PaginationBar({ totalItems, currentPage, itemsPerPage, onPageChange }) {
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  if (totalItems === 0 || totalPages <= 1) return null;
  const safePage = Math.min(currentPage, totalPages);
  const start = (safePage - 1) * itemsPerPage + 1;
  const end = Math.min(safePage * itemsPerPage, totalItems);

  return (
    <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
      <span>
        {start}–{end} of {totalItems}
      </span>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          disabled={safePage === 1}
          className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition"
          title="Previous Page"
        >
          <ChevronLeft size={14} />
        </button>
        {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            onClick={() => onPageChange(n)}
            className={`min-w-[28px] h-7 rounded-md text-xs font-semibold transition ${
              n === safePage
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {n}
          </button>
        ))}
        <button
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          disabled={safePage === totalPages}
          className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition"
          title="Next Page"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

export default function SslCertificatesView({ vpsStatus, showNotification }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [deletingKey, setDeletingKey] = useState(null);
  const [activeTab, setActiveTab] = useState('certs'); // 'certs' | 'domains'
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all, valid, expiring, expired, unsecured
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  // Issue SSL Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [testingDns, setTestingDns] = useState(false);
  const [dnsTestResult, setDnsTestResult] = useState(null);
  const [targetDomain, setTargetDomain] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [forceRedirect, setForceRedirect] = useState(true);

  // Details & Confirmation Modals (replaces window.confirm/alert)
  const [selectedCert, setSelectedCert] = useState(null);
  const [renewConfirm, setRenewConfirm] = useState(null); // null | { mode: 'all' | 'single', certName?: string }
  const [deleteTarget, setDeleteTarget] = useState(null); // null | { kind: 'cert' | 'domain', name: string }
  const [deleteStep, setDeleteStep] = useState(1);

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

  const handleConfirmRenew = async () => {
    if (!renewConfirm || renewing) return;
    setRenewing(true);
    try {
      const body = renewConfirm.mode === 'single' ? { certName: renewConfirm.certName } : {};
      const res = await fetch('/api/ssl/renew', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Failed to renew certificate(s)');
      if (showNotification) {
        showNotification(
          renewConfirm.mode === 'single'
            ? `Certificate "${renewConfirm.certName}" renewed!`
            : resJson.message || 'Certificates renewed successfully!'
        );
      }
      setRenewConfirm(null);
      await fetchSsl();
    } catch (err) {
      if (showNotification) showNotification(`Renewal failed: ${err.message}`);
    } finally {
      setRenewing(false);
    }
  };

  const handleExecuteDelete = async () => {
    if (!deleteTarget || deletingKey) return;
    const { kind, name } = deleteTarget;
    setDeletingKey(name);
    try {
      const url = kind === 'cert'
        ? `/api/ssl/certificates/${encodeURIComponent(name)}`
        : `/api/ssl/domains/${encodeURIComponent(name)}`;
      const res = await fetch(url, { method: 'DELETE' });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || `Failed to delete ${kind}`);
      if (showNotification) {
        showNotification(
          kind === 'cert'
            ? `SSL certificate for "${name}" removed.`
            : `Domain configuration for "${name}" removed successfully!`
        );
      }
      setDeleteTarget(null);
      setDeleteStep(1);
      await fetchSsl();
    } catch (err) {
      if (showNotification) showNotification(`Delete failed: ${err.message}`);
    } finally {
      setDeletingKey(null);
    }
  };

  const handleTestDns = async () => {
    if (!targetDomain.trim()) {
      setDnsTestResult({ success: false, output: 'Please enter a domain name first.' });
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

  const openIssueModalForDomain = (dom = '') => {
    setTargetDomain(dom);
    setDnsTestResult(null);
    setIsModalOpen(true);
  };

  const certificates = data?.certificates || [];
  const domains = data?.domains || [];
  const stats = data?.stats || {};
  const certbotInstalled = Boolean(data?.certbotInstalled);
  const autoRenewActive = Boolean(data?.autoRenewActive);

  const unsecuredDomains = useMemo(() => domains.filter((d) => !d.hasSsl), [domains]);

  const filteredCerts = useMemo(() => certificates.filter((c) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.domains.some((d) => d.toLowerCase().includes(q));

    if (statusFilter === 'valid') return matchesSearch && !c.isExpired && c.daysRemaining > 14;
    if (statusFilter === 'expiring') return matchesSearch && !c.isExpired && c.daysRemaining <= 14;
    if (statusFilter === 'expired') return matchesSearch && c.isExpired;
    return matchesSearch;
  }), [certificates, search, statusFilter]);

  const filteredDomains = useMemo(() => domains.filter((d) => {
    const q = search.toLowerCase();
    const matchesSearch = !q || d.domain.toLowerCase().includes(q);
    if (statusFilter === 'valid') return matchesSearch && d.hasSsl;
    if (statusFilter === 'expiring') return matchesSearch && d.status === 'expiring_soon';
    if (statusFilter === 'expired') return matchesSearch && d.status === 'expired';
    if (statusFilter === 'unsecured') return matchesSearch && !d.hasSsl;
    return matchesSearch;
  }), [domains, search, statusFilter]);

  const handleSwitchTab = (tab) => {
    setActiveTab(tab);
    setStatusFilter('all');
    setCurrentPage(1);
  };

  const handleSearchChange = (val) => {
    setSearch(val);
    setCurrentPage(1);
  };

  const handleStatusChange = (f) => {
    setStatusFilter(f);
    setCurrentPage(1);
  };

  const certTotalPages = Math.max(1, Math.ceil(filteredCerts.length / itemsPerPage));
  const safeCertPage = Math.min(currentPage, certTotalPages);
  const paginatedCerts = filteredCerts.slice((safeCertPage - 1) * itemsPerPage, safeCertPage * itemsPerPage);

  const domainTotalPages = Math.max(1, Math.ceil(filteredDomains.length / itemsPerPage));
  const safeDomainPage = Math.min(currentPage, domainTotalPages);
  const paginatedDomains = filteredDomains.slice((safeDomainPage - 1) * itemsPerPage, safeDomainPage * itemsPerPage);

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center shadow-sm">
        <Activity className="animate-spin mx-auto mb-3 text-indigo-600 dark:text-indigo-400" size={32} />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">Auditing SSL certificates & Nginx domains...</p>
        <p className="text-xs text-slate-400 mt-1">Inspecting Certbot Let’s Encrypt vaults, expiry timers, and HTTPS routes</p>
      </div>
    );
  }

  const certCoveragePct = stats.totalCerts ? Math.round(((stats.validCerts || 0) / stats.totalCerts) * 100) : 100;
  const domainCoveragePct = stats.totalDomains ? Math.round(((stats.securedDomains || 0) / stats.totalDomains) * 100) : 100;

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Compact SaaS Page Header */}
      <div className="-mt-3 sm:-mt-4 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock size={18} className="text-cyan-600 dark:text-cyan-400 shrink-0" />
              SSL Certificates & HTTPS
            </h2>
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
              certbotInstalled
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${certbotInstalled ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              {certbotInstalled ? 'Certbot Ready' : 'Certbot Standby'}
            </span>
            {autoRenewActive && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60">
                <Clock size={10} /> Auto-Renew Active
              </span>
            )}
          </div>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Automated Let’s Encrypt TLS provisioning and Nginx HTTPS reverse proxy routing.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full lg:w-auto flex-wrap">
          <button
            onClick={() => fetchSsl(true)}
            disabled={refreshing || loading}
            title="Scan certificates and domain bindings"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-all disabled:opacity-50"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin text-indigo-500' : 'text-slate-500 dark:text-slate-400'} />
            <span>Scan</span>
          </button>

          <button
            onClick={() => setRenewConfirm({ mode: 'all' })}
            disabled={renewing || certificates.length === 0}
            title="Renew all Let’s Encrypt certificates"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-all disabled:opacity-40"
          >
            <Layers size={13} className={renewing ? 'animate-spin text-indigo-500' : 'text-slate-500 dark:text-slate-400'} />
            <span>Renew Expiring</span>
          </button>

          <button
            onClick={() => openIssueModalForDomain('')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-500/20 ml-auto lg:ml-0"
          >
            <Plus size={15} />
            <span>Issue SSL</span>
          </button>
        </div>
      </div>

      {/* 2. Compact 4-Card Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Card 1: Active Certificates */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                Active Certificates
              </span>
              <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5 flex items-baseline gap-1.5">
                <span>{stats.validCerts || 0}</span>
                <span className="text-xs font-normal text-slate-400">/ {stats.totalCerts || 0} vaults</span>
              </div>
            </div>
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold border shrink-0 ${
              stats.expiredCerts > 0
                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
            }`}>
              <ShieldCheck size={16} />
            </div>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${stats.expiredCerts > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`}
              style={{ width: `${certCoveragePct}%` }}
            />
          </div>
        </div>

        {/* Card 2: Domain HTTPS Coverage */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                HTTPS Coverage
              </span>
              <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5 flex items-baseline gap-1.5">
                <span>{stats.securedDomains || 0}</span>
                <span className="text-xs font-normal text-slate-400">/ {stats.totalDomains || 0} domains</span>
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-center shrink-0">
              <Globe size={16} />
            </div>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-500 transition-all duration-500"
              style={{ width: `${domainCoveragePct}%` }}
            />
          </div>
        </div>

        {/* Card 3: Auto-Renewal Daemon */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
              Auto-Renewal
            </span>
            <div className="mt-1 flex items-center gap-1.5">
              <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold border ${
                autoRenewActive
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
              }`}>
                {autoRenewActive ? 'Active (Twice Daily)' : 'Manual Only'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
              Renews certs &lt; 30d automatically
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200/70 dark:border-sky-800/60 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
            <Clock size={16} />
          </div>
        </div>

        {/* Card 4: Certificate Authority */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
              Certificate Authority
            </span>
            <div className="text-xs font-bold text-slate-900 dark:text-white mt-1 truncate">
              Let’s Encrypt ACME v2
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
              ECDSA / RSA • 90-day TLS
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <Key size={16} />
          </div>
        </div>
      </div>

      {/* 3. Toolbar: Tabs + Search + Filter */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 flex-wrap">
        <div className="flex bg-slate-100 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80">
          <button
            onClick={() => handleSwitchTab('certs')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'certs'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Lock size={13} />
            <span>Certificates ({certificates.length})</span>
          </button>

          <button
            onClick={() => handleSwitchTab('domains')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'domains'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Globe size={13} />
            <span>Host Domains ({domains.length})</span>
            {unsecuredDomains.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                {unsecuredDomains.length} HTTP
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
          <div className="relative flex-1 sm:w-60">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={activeTab === 'certs' ? 'Search certificate or domain...' : 'Search domain names...'}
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

          <div className="flex bg-slate-100 dark:bg-slate-800/90 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700/80 text-xs">
            {['all', 'valid', activeTab === 'domains' ? 'unsecured' : 'expiring', 'expired'].map((f) => (
              <button
                key={f}
                onClick={() => handleStatusChange(f)}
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
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            {filteredCerts.length === 0 ? (
              <div className="py-12 text-center flex flex-col items-center justify-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
                  <Lock size={22} />
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">No SSL Certificates Found</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1 mb-4">
                  {search || statusFilter !== 'all'
                    ? 'No certificates match your current filter.'
                    : 'Issue free Let’s Encrypt TLS certificates with 1 click for any domain on this VPS.'}
                </p>
                {(search || statusFilter !== 'all') ? (
                  <button
                    onClick={() => { setSearch(''); setStatusFilter('all'); }}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  >
                    Clear Filters
                  </button>
                ) : (
                  <button
                    onClick={() => openIssueModalForDomain('')}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
                  >
                    <Plus size={14} className="inline mr-1" /> Issue Your First Certificate
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[10px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold whitespace-nowrap">
                    <th className="py-2.5 px-4">Certificate</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Validity</th>
                    <th className="py-2.5 px-3">Issuer</th>
                    <th className="py-2.5 px-3">HTTPS Target</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  {paginatedCerts.map((cert) => {
                    const isExpiring = !cert.isExpired && cert.daysRemaining <= 14;
                    const isExpired = cert.isExpired;
                    const lifePct = isExpired ? 0 : Math.min(100, Math.max(4, Math.round(((cert.daysRemaining || 0) / 90) * 100)));

                    return (
                      <tr
                        key={cert.name}
                        className={`transition-colors ${
                          isExpired
                            ? 'bg-rose-50/85 dark:bg-rose-950/30 hover:bg-rose-100/75 dark:hover:bg-rose-950/45'
                            : isExpiring
                              ? 'bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/35'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/35'
                        }`}
                      >
                        <td className={`py-2.5 px-4 ${isExpired ? 'shadow-[inset_3px_0_0_#f43f5e]' : isExpiring ? 'shadow-[inset_3px_0_0_#f59e0b]' : ''}`}>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-white font-mono text-xs whitespace-nowrap">
                              {cert.name}
                            </span>
                            {cert.domains?.length > 1 && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 font-semibold border border-indigo-200 dark:border-indigo-800 whitespace-nowrap">
                                +{cert.domains.length - 1} SAN
                              </span>
                            )}
                          </div>
                          {cert.domains?.length > 1 && (
                            <div className="text-[10px] text-slate-400 truncate max-w-[240px] mt-0.5 font-mono">
                              {cert.domains.join(', ')}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {isExpired ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                              <ShieldAlert size={11} />
                              Expired
                            </span>
                          ) : isExpiring ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              <AlertTriangle size={11} />
                              Expiring ({cert.daysRemaining}d)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <ShieldCheck size={11} />
                              Active
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className={`font-bold text-xs ${isExpired ? 'text-rose-700 dark:text-rose-300' : 'text-slate-800 dark:text-slate-200'}`}>
                              {isExpired ? 'Expired' : `${cert.daysRemaining}d left`}
                            </span>
                            <div className="w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
                              <div
                                className={`h-full rounded-full ${isExpired ? 'bg-rose-500' : isExpiring ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                style={{ width: `${lifePct}%` }}
                              />
                            </div>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {cert.expiryDate ? cert.expiryDate.split(' ')[0] : '—'}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 text-xs">{cert.keyType}</span>
                          <span className="text-slate-400 text-[10px] block">{cert.issuer}</span>
                        </td>

                        <td className="py-2.5 px-3 max-w-[230px]">
                          <a
                            href={`https://${cert.primaryDomain}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-mono text-xs font-medium max-w-full"
                          >
                            <span className="truncate">https://{cert.primaryDomain}</span>
                            <ExternalLink size={11} className="shrink-0" />
                          </a>
                        </td>

                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setSelectedCert(cert)}
                              title="Inspect certificate paths and serial number"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                            >
                              <Eye size={12} />
                              <span>Details</span>
                            </button>
                            <button
                              onClick={() => setRenewConfirm({ mode: 'single', certName: cert.name })}
                              title="Force renew this certificate"
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 transition-colors"
                            >
                              Renew
                            </button>
                            <button
                              onClick={() => { setDeleteTarget({ kind: 'cert', name: cert.name }); setDeleteStep(1); }}
                              disabled={deletingKey === cert.name}
                              title="Delete this SSL certificate"
                              className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                            >
                              <Trash2 size={14} className={deletingKey === cert.name ? 'animate-spin' : ''} />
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
            totalItems={filteredCerts.length}
            currentPage={safeCertPage}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
          />
        </div>
      )}

      {/* 4B. TAB 2: DISCOVERED HOST DOMAINS & HTTPS PERMISSION */}
      {activeTab === 'domains' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            {filteredDomains.length === 0 ? (
              <div className="py-12 text-center text-slate-500 dark:text-slate-400 text-xs flex flex-col items-center justify-center">
                <Globe size={24} className="text-slate-400 mb-2" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  {search || statusFilter !== 'all' ? 'No host domains match your filter.' : 'No domains currently routed on this VPS.'}
                </p>
                {(search || statusFilter !== 'all') && (
                  <button
                    onClick={() => { setSearch(''); setStatusFilter('all'); }}
                    className="mt-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold hover:underline"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[10px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold whitespace-nowrap">
                    <th className="py-2.5 px-4">Domain</th>
                    <th className="py-2.5 px-3">HTTPS Status</th>
                    <th className="py-2.5 px-3">Certificate</th>
                    <th className="py-2.5 px-3">Validity</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs font-mono">
                  {paginatedDomains.map((dom) => {
                    const isUnsecured = !dom.hasSsl;
                    return (
                      <tr
                        key={dom.domain}
                        className={`transition-colors ${
                          isUnsecured
                            ? 'bg-amber-50/75 dark:bg-amber-950/25 hover:bg-amber-100/65 dark:hover:bg-amber-950/40'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/35'
                        }`}
                      >
                        <td className={`py-2.5 px-4 whitespace-nowrap ${isUnsecured ? 'shadow-[inset_3px_0_0_#f59e0b]' : ''}`}>
                          <strong className="text-slate-900 dark:text-white font-bold text-xs sm:text-[13px]">
                            {dom.domain}
                          </strong>
                        </td>

                        <td className="py-2.5 px-3 font-sans whitespace-nowrap">
                          {dom.hasSsl ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <Lock size={11} />
                              HTTPS Enabled
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              <AlertTriangle size={11} />
                              HTTP Only (No SSL)
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {dom.certName ? (
                            <span className="text-indigo-600 dark:text-indigo-400 font-semibold">{dom.certName}</span>
                          ) : (
                            <span className="text-slate-400">None attached</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {dom.hasSsl ? (
                            <span className="text-slate-700 dark:text-slate-300 font-semibold">
                              {dom.daysRemaining}d left
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400 font-sans text-xs font-medium">
                              Unencrypted traffic
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-4 text-right font-sans whitespace-nowrap">
                          {dom.hasSsl ? (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <a
                                href={`https://${dom.domain}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                              >
                                <span>Open</span>
                                <ExternalLink size={12} />
                              </a>
                              {dom.certName && (
                                <button
                                  onClick={() => { setDeleteTarget({ kind: 'cert', name: dom.certName }); setDeleteStep(1); }}
                                  disabled={deletingKey === dom.certName}
                                  title={`Revoke SSL certificate for ${dom.domain}`}
                                  className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors disabled:opacity-50"
                                >
                                  <Lock size={14} className={deletingKey === dom.certName ? 'animate-spin' : ''} />
                                </button>
                              )}
                              <button
                                onClick={() => { setDeleteTarget({ kind: 'domain', name: dom.domain }); setDeleteStep(1); }}
                                disabled={deletingKey === dom.domain}
                                title={`Delete Nginx domain config for ${dom.domain}`}
                                className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                              >
                                <Trash2 size={14} className={deletingKey === dom.domain ? 'animate-spin' : ''} />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => openIssueModalForDomain(dom.domain)}
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
                              >
                                <Lock size={12} />
                                <span>Enable HTTPS</span>
                              </button>
                              <button
                                onClick={() => { setDeleteTarget({ kind: 'domain', name: dom.domain }); setDeleteStep(1); }}
                                disabled={deletingKey === dom.domain}
                                title={`Delete Nginx domain config for ${dom.domain}`}
                                className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                              >
                                <Trash2 size={14} className={deletingKey === dom.domain ? 'animate-spin' : ''} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <PaginationBar
            totalItems={filteredDomains.length}
            currentPage={safeDomainPage}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
          />
        </div>
      )}

      {/* 5. ISSUE SSL CERTIFICATE MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Lock size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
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
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleIssueCert} className="p-5 flex flex-col gap-4">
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

                {unsecuredDomains.length > 0 && (
                  <div className="mt-2">
                    <span className="text-[10px] text-slate-400 block mb-1">Quick choose from HTTP-only domains:</span>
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
                  Redirect insecure HTTP (port 80) requests to HTTPS (port 443) via HTTP 301.
                </label>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60">
                <div className="text-xs text-sky-800 dark:text-sky-300">
                  <span className="font-bold block">Pre-Check DNS Resolution</span>
                  <span className="text-[11px] text-sky-700/80 dark:text-sky-400/80">
                    Verify DNS points to this VPS before requesting certificate.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleTestDns}
                  disabled={testingDns}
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
                    {dnsTestResult.success ? 'DNS Pre-Check Succeeded!' : 'DNS Pre-Check Notice'}
                  </div>
                  <div className="text-[11px] break-words max-h-20 overflow-y-auto">
                    {dnsTestResult.output}
                  </div>
                </div>
              )}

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
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-all shadow-sm shadow-emerald-500/20 disabled:opacity-50 flex items-center gap-2"
                >
                  {submitting ? (
                    <>
                      <Activity size={14} className="animate-spin" />
                      <span>Provisioning...</span>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                  <Key size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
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
                <X size={17} />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-3 text-xs">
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

      {/* 7. RENEW CONFIRMATION MODAL */}
      {renewConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-900 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                <RefreshCw size={17} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {renewConfirm.mode === 'single' ? `Renew "${renewConfirm.certName}"?` : 'Renew Expiring Certificates?'}
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Let’s Encrypt ACME renewal via Certbot
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {renewConfirm.mode === 'single'
                ? <>Force-renew TLS certificate for <strong className="font-mono text-slate-900 dark:text-white">{renewConfirm.certName}</strong> and reload Nginx?</>
                : 'Check and renew all expiring Let’s Encrypt certificates on this VPS and reload Nginx?'
              }
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setRenewConfirm(null)}
                disabled={renewing}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRenew}
                disabled={renewing}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition disabled:opacity-50"
              >
                <RefreshCw size={13} className={renewing ? 'animate-spin' : ''} />
                <span>{renewing ? 'Renewing...' : 'Confirm Renew'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. 2-STEP DELETE / REVOKE CONFIRMATION MODAL */}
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
                    {deleteStep === 1
                      ? (deleteTarget.kind === 'cert' ? 'Revoke SSL Certificate' : 'Delete Host Domain')
                      : 'Final Confirmation'}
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
                  {deleteTarget.kind === 'cert'
                    ? <>Delete SSL certificate for <strong className="font-mono text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{deleteTarget.name}</strong>?</>
                    : <>Remove Nginx virtual host configuration for <strong className="font-mono text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{deleteTarget.name}</strong>?</>
                  }
                </p>
                <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5 leading-relaxed">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    {deleteTarget.kind === 'cert'
                      ? 'This will revert the domain Nginx config back to unencrypted HTTP.'
                      : 'This removes the virtual host block from Nginx and reloads the web server.'}
                  </span>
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
                    <strong className="block font-bold text-rose-900 dark:text-rose-200 mb-1">Permanent Action:</strong>
                    Are you sure you want to permanently remove <strong className="font-mono">{deleteTarget.name}</strong>?
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setDeleteStep(1)}
                    disabled={!!deletingKey}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition"
                  >
                    ← Back
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setDeleteTarget(null); setDeleteStep(1); }}
                      disabled={!!deletingKey}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!!deletingKey}
                      onClick={handleExecuteDelete}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-sm transition disabled:opacity-50"
                    >
                      <Trash2 size={13} />
                      <span>{deletingKey ? 'Removing...' : 'Confirm Delete (2/2)'}</span>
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
