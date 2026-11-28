import React, { useState } from 'react';
import { Rocket, Plus, GitBranch, Globe, RotateCw, Square, Trash2, FileText, Search, X, RefreshCw, AlertTriangle, ChevronLeft, ChevronRight, MoreHorizontal, Play } from 'lucide-react';
import ManageDomainsModal from './ManageDomainsModal';

export default function DeploymentsView({ deployments = [], onOpenDeploy, onAction, onOpenLogs, onRefresh }) {
  const [search, setSearch] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedDomainApp, setSelectedDomainApp] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);

  // Pagination state (1, 2, 3...)
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  // 2-Time Confirmation Delete Modal state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteStep, setDeleteStep] = useState(1); // 1 or 2
  const [isDeleting, setIsDeleting] = useState(false);

  const handleRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const handleSearchChange = (val) => {
    setSearch(val);
    setCurrentPage(1);
  };

  const filtered = (deployments || []).filter((app) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase().trim();
    return (
      (app.name && app.name.toLowerCase().includes(q)) ||
      (app.domain && app.domain.toLowerCase().includes(q)) ||
      (app.port && String(app.port).includes(q)) ||
      (app.type && app.type.toLowerCase().includes(q)) ||
      (app.branch && app.branch.toLowerCase().includes(q)) ||
      (app.status && app.status.toLowerCase().includes(q))
    );
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  const handleExecuteDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await onAction(deleteTarget.id, 'delete');
      setDeleteTarget(null);
      setDeleteStep(1);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="-mt-3 sm:-mt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Rocket size={18} className="text-cyan-600 dark:text-cyan-400 shrink-0" />
            App Deployments & Production Pipelines
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Deploy web apps and APIs directly from Git.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search deployments..."
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="w-full pl-9 pr-8 py-2 rounded-xl text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-sm"
            />
            {search && (
              <button
                onClick={() => handleSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {onRefresh && (
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              title="Refresh deployments list"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-all disabled:opacity-50 shrink-0"
            >
              <RefreshCw size={14} className={isRefreshing ? 'animate-spin text-indigo-500' : 'text-slate-400'} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}

          <button
            onClick={onOpenDeploy}
            className="whitespace-nowrap flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20 shrink-0"
          >
            <Plus size={16} />
            Deploy New App
          </button>
        </div>
      </div>

      {deployments.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/80 flex items-center justify-center mx-auto mb-4 text-cyan-600 dark:text-cyan-400">
            <Rocket size={28} />
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">No Applications Deployed Yet</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1.5 mb-6">
            Deploy your first web application from GitHub or Docker with one click.
          </p>
          <button
            onClick={onOpenDeploy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20"
          >
            <Plus size={16} />
            Deploy Now
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-3 text-slate-400">
            <Search size={22} />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">No deployments found</h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 mb-4">
            No applications match your search for "{search}".
          </p>
          <button
            onClick={() => handleSearchChange('')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            Clear Search
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {paginated.map((app, idx) => {
            const isHealthy = app.status === 'healthy';
            const isDeploying = app.status === 'deploying';
            const isStopped = app.status === 'stopped';
            const itemNumber = (safePage - 1) * itemsPerPage + idx + 1;

            return (
              <div
                key={app.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col gap-4"
              >
                <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-4">
                  <div className="flex items-center gap-3">
                    {/* Item Number Badge (01, 02, 03...) */}
                    <div
                      title={`Deployment #${itemNumber}`}
                      className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 flex items-center justify-center font-mono font-bold text-xs text-slate-700 dark:text-slate-300 shadow-2xs shrink-0 select-none"
                    >
                      {itemNumber < 10 ? `0${itemNumber}` : itemNumber}
                    </div>

                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-base font-bold text-slate-900 dark:text-white">{app.name}</h4>
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${isHealthy
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                            : isDeploying
                              ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60'
                              : isStopped
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
                                : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
                          }`}>
                          {isHealthy ? 'Healthy & Serving' : isDeploying ? 'Deploying...' : isStopped ? 'Stopped' : (app.status || 'Unknown')}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 mt-1 flex-wrap">
                        <span className="flex items-center gap-1 font-medium">
                          <GitBranch size={13} className="text-slate-400" />
                          {app.branch || 'main'}
                        </span>
                        <span>Type: <strong className="font-semibold text-slate-700 dark:text-slate-300">{app.type || 'Node.js'}</strong></span>
                        <span>Port: <strong className="font-mono font-bold text-sky-600 dark:text-sky-400">{app.port || 3000}</strong></span>
                        {app.domain && (() => {
                          const domainList = String(app.domain).split(/[\s,]+/).filter(Boolean);
                          if (domainList.length === 0) return null;
                          return (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>Domains:</span>
                              <a
                                href={`http://${domainList[0]}`}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono text-slate-700 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-[11px] hover:underline"
                              >
                                {domainList[0]}
                              </a>
                              {domainList.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setManagingDomainsApp(app)}
                                  title={`Additional domains:\n${domainList.slice(1).join('\n')}\nClick to manage domains`}
                                  className="font-mono text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/60 dark:border-indigo-800/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer"
                                >
                                  +{domainList.length - 1}
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Compact action buttons with More dropdown */}
                  <div className="flex items-center gap-1.5 flex-wrap relative">
                    <button
                      onClick={() => onOpenLogs(app)}
                      title="View build and runtime logs"
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700/80 transition shadow-2xs"
                    >
                      <FileText size={12} className="text-slate-500" />
                      <span>Logs</span>
                    </button>

                    <button
                      onClick={() => setSelectedDomainApp(app)}
                      title="Manage subdomains and Let's Encrypt SSL"
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/80 hover:bg-cyan-100 dark:hover:bg-cyan-900/60 transition shadow-2xs"
                    >
                      <Globe size={12} className="text-cyan-500" />
                      <span>Domains</span>
                    </button>

                    <button
                      onClick={() => onAction(app.id, 'redeploy')}
                      title="Pull latest code from Git and rebuild"
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/80 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition shadow-2xs"
                    >
                      <RotateCw size={12} className="text-sky-500" />
                      <span>Redeploy</span>
                    </button>

                    {/* Consolidated More Actions (•••) Dropdown */}
                    <div className="relative">
                      <button
                        onClick={() => setOpenMenuId(openMenuId === app.id ? null : app.id)}
                        title="More Actions (Restart, Stop, Delete)"
                        className={`flex items-center justify-center p-1.5 rounded-lg text-xs border transition shadow-2xs ${openMenuId === app.id
                            ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white border-slate-300 dark:border-slate-600'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                      >
                        <MoreHorizontal size={15} />
                      </button>

                      {openMenuId === app.id && (
                        <>
                          <div
                            className="fixed inset-0 z-20"
                            onClick={() => setOpenMenuId(null)}
                          />
                          <div className="absolute right-0 top-full mt-1.5 w-44 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl py-1.5 z-30 animate-in fade-in duration-100">
                            {isStopped ? (
                              <button
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onAction(app.id, 'restart');
                                }}
                                className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition"
                              >
                                <Play size={13} className="text-emerald-500 fill-emerald-500" />
                                <span>Start Process</span>
                              </button>
                            ) : (
                              <>
                                <button
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onAction(app.id, 'restart');
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                                >
                                  <RefreshCw size={13} className="text-slate-500" />
                                  <span>Restart Process</span>
                                </button>

                                <button
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onAction(app.id, 'stop');
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition"
                                >
                                  <Square size={13} className="text-amber-500 fill-amber-500" />
                                  <span>Stop Process</span>
                                </button>
                              </>
                            )}

                            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                            <button
                              onClick={() => {
                                setOpenMenuId(null);
                                setDeleteTarget(app);
                                setDeleteStep(1);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                            >
                              <Trash2 size={13} className="text-rose-500" />
                              <span>Delete Deployment...</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Recent build logs snippet preview */}
                {app.logs && app.logs.length > 0 && (
                  <div className="bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-4">
                    <span className="truncate">
                      {app.logs[app.logs.length - 1]}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                      Last updated: {app.lastDeployed ? new Date(app.lastDeployed).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) + ' IST' : 'N/A'}
                    </span>
                  </div>
                )}
              </div>
            );
          })}

          {/* Pagination Navigation Bar (1, 2, 3...) */}
          {filtered.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
              <div>
                Showing <span className="font-semibold text-slate-700 dark:text-slate-200">{(safePage - 1) * itemsPerPage + 1}</span> to <span className="font-semibold text-slate-700 dark:text-slate-200">{Math.min(safePage * itemsPerPage, filtered.length)}</span> of <span className="font-semibold text-slate-700 dark:text-slate-200">{filtered.length}</span> deployments
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={safePage === 1}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-800 transition shadow-2xs"
                  title="Previous Page"
                >
                  <ChevronLeft size={14} />
                </button>

                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`min-w-[32px] h-8 px-2 rounded-lg font-bold text-xs transition shadow-2xs ${pageNum === safePage
                        ? 'bg-indigo-600 text-white shadow-indigo-500/30'
                        : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                  >
                    {pageNum}
                  </button>
                ))}

                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={safePage === totalPages}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-800 transition shadow-2xs"
                  title="Next Page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Domain Management Modal */}
      {selectedDomainApp && (
        <ManageDomainsModal
          app={selectedDomainApp}
          onClose={() => setSelectedDomainApp(null)}
          onUpdated={onRefresh}
        />
      )}

      {/* 2-Step Confirmation Modal For Deletion */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5 animate-in fade-in duration-150">
            {/* Header with step progress */}
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <Trash2 size={17} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {deleteStep === 1 ? 'Delete Deployment' : 'Final Warning: Confirm Deletion'}
                  </h3>
                  <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    Confirmation Step {deleteStep} of 2
                  </span>
                </div>
              </div>

              {/* Progress step indicators */}
              <div className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${deleteStep >= 1 ? 'bg-rose-500' : 'bg-slate-300 dark:bg-slate-700'}`} />
                <span className={`w-2.5 h-2.5 rounded-full ${deleteStep === 2 ? 'bg-rose-600 ring-2 ring-rose-300 dark:ring-rose-900' : 'bg-slate-300 dark:bg-slate-700'}`} />
              </div>
            </div>

            {deleteStep === 1 ? (
              /* STEP 1: INITIAL WARNING */
              <div className="space-y-4">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Are you sure you want to delete <strong className="text-slate-900 dark:text-white font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{deleteTarget.name}</strong>?
                </p>

                <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div className="leading-relaxed">
                    This will stop the active process running on port <strong>{deleteTarget.port || '3000'}</strong> and unbind linked domain routing.
                  </div>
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
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 shadow-sm transition"
                  >
                    <span>Proceed to Step 2 (1/2) →</span>
                  </button>
                </div>
              </div>
            ) : (
              /* STEP 2: FINAL CONFIRMATION */
              <div className="space-y-4">
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl text-xs text-rose-800 dark:text-rose-300 leading-relaxed flex items-start gap-2.5">
                  <AlertTriangle size={18} className="shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                  <div>
                    <strong className="block font-bold text-rose-900 dark:text-rose-200 mb-1">Permanent Deletion Warning:</strong>
                    This action is immediate and cannot be recovered. Application files and Nginx reverse proxy configuration for <span className="font-mono font-bold">{deleteTarget.name}</span> will be permanently removed.
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Please click <strong>Permanently Delete</strong> below to confirm for the 2nd time:
                </p>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setDeleteStep(1)}
                    disabled={isDeleting}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition"
                  >
                    ← Back to Step 1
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
                      onClick={handleExecuteDelete}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-sm shadow-rose-600/30 transition disabled:opacity-50"
                    >
                      <Trash2 size={13} />
                      <span>{isDeleting ? 'Deleting...' : 'Permanently Delete (Confirmed 2/2)'}</span>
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
