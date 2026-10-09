import React, { useState, useEffect } from 'react';
import { X, Globe, Shield, ShieldCheck, Plus, Trash2, Loader2, ArrowRight, CheckCircle2, AlertCircle, ExternalLink } from 'lucide-react';

export default function ManageDomainsModal({ app, onClose, onUpdated }) {
  const [domains, setDomains] = useState([]);
  const [hasSsl, setHasSsl] = useState(false);
  const [loading, setLoading] = useState(true);
  const [newDomain, setNewDomain] = useState('');
  const [enableSsl, setEnableSsl] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!app) return;
    fetchDomains();
  }, [app]);

  const fetchDomains = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/deployments/${app.id}/domains`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch domains');
      setDomains(data.domains || []);
      setHasSsl(Boolean(data.hasSsl));
    } catch (err) {
      // Fallback to app.domain
      const fallback = app.domain ? String(app.domain).split(/[\s,]+/).filter(Boolean) : [];
      setDomains(fallback);
    } finally {
      setLoading(false);
    }
  };

  const handleAddDomain = async (e) => {
    e.preventDefault();
    if (!newDomain.trim()) return;

    setError('');
    setMessage(null);
    setSubmitting(true);

    const entered = newDomain.split(/[\s,]+/).map((d) => d.trim().toLowerCase()).filter(Boolean);
    const updatedList = Array.from(new Set([...domains, ...entered]));

    try {
      const res = await fetch(`/api/deployments/${app.id}/domains`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domains: updatedList,
          enableSsl
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to configure domains');

      setDomains(data.domains || updatedList);
      setHasSsl(Boolean(data.hasSsl));
      setMessage(data.message || 'Domains successfully updated and routed in Nginx!');
      setNewDomain('');
      if (onUpdated) onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveDomain = async (domainToRemove) => {
    if (!window.confirm(`Remove "${domainToRemove}" from ${app.name}?`)) return;

    setError('');
    setMessage(null);
    setSubmitting(true);

    const updatedList = domains.filter((d) => d !== domainToRemove);
    if (updatedList.length === 0) {
      setError('Cannot remove all domains. Deployments must have at least one domain or be managed without domain.');
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch(`/api/deployments/${app.id}/domains`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domains: updatedList,
          enableSsl: hasSsl
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to update domains');

      setDomains(data.domains || updatedList);
      setMessage(`Removed "${domainToRemove}" from Nginx.`);
      if (onUpdated) onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/80 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
              <Globe size={20} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Manage Domains & Subdomains
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Application: <strong className="text-slate-700 dark:text-slate-300">{app.name}</strong> • Port: <strong className="font-mono text-sky-600 dark:text-sky-400">{app.port}</strong>
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex flex-col gap-5">
          {/* Active Domains List */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Active Domains &amp; Subdomains ({domains.length})
            </label>
            {loading ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
                <Loader2 size={16} className="animate-spin text-indigo-500" />
                <span>Reading Nginx virtual host configurations...</span>
              </div>
            ) : domains.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                No custom domains mapped yet. Add your first domain below.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {domains.map((dom) => (
                  <div 
                    key={dom} 
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {hasSsl ? (
                        <ShieldCheck size={16} className="text-emerald-500 shrink-0" />
                      ) : (
                        <Globe size={16} className="text-slate-400 shrink-0" />
                      )}
                      <span className="font-mono text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {dom}
                      </span>
                      <a 
                        href={`http://${dom}`} 
                        target="_blank" 
                        rel="noreferrer" 
                        className="text-slate-400 hover:text-sky-500 transition-colors shrink-0"
                        title="Open in new tab"
                      >
                        <ExternalLink size={13} />
                      </a>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        hasSsl 
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                          : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
                      }`}>
                        {hasSsl ? 'HTTPS Active' : 'HTTP'}
                      </span>
                      {domains.length > 1 && (
                        <button
                          onClick={() => handleRemoveDomain(dom)}
                          disabled={submitting}
                          title="Remove this domain"
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition disabled:opacity-50"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add Subdomain Form */}
          <form onSubmit={handleAddDomain} className="p-4 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/50 flex flex-col gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-900 dark:text-white mb-1">
                Add New Domain or Subdomain
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. admin.tarunkyadari.in or career.mydomain.com"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  disabled={submitting}
                  className="flex-1 px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={submitting || !newDomain.trim()}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition disabled:opacity-50 shrink-0"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Configuring...</span>
                    </>
                  ) : (
                    <>
                      <Plus size={15} />
                      <span>Add Domain</span>
                    </>
                  )}
                </button>
              </div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                Multiple domains can be separated by commas (e.g. <code>dev.domain.com, career.domain.com</code>).
              </span>
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={enableSsl}
                onChange={(e) => setEnableSsl(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-700"
              />
              <span>Automatically provision / expand Let's Encrypt SSL certificate (Certbot)</span>
            </label>
          </form>

          {/* Feedback Messages */}
          {error && (
            <div className="flex items-start gap-2 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {message && (
            <div className="flex items-start gap-2 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 rounded-xl text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
              <span>{message}</span>
            </div>
          )}

          {/* Automated workflow info banner */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex flex-col gap-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">⚡ Automated Background Actions:</span>
            <span>1. Updates Nginx <code>server_name</code> and reverse proxy to <code>localhost:{app.port}</code>.</span>
            <span>2. Auto-expands the Let's Encrypt SSL certificate with Certbot.</span>
            <span>3. Tests Nginx syntax and reloads Nginx safely with zero downtime.</span>
            <span className="text-amber-600 dark:text-amber-400 mt-0.5">
              ⚠️ Ensure DNS A-Records for all new subdomains point to your server IP.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

