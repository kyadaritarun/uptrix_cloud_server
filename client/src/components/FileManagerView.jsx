import React, { useState, useEffect } from 'react';
import { 
  FolderTree, File, Folder, Edit3, Save, X, Terminal, ArrowUp, RefreshCw, 
  Check, Trash2, FolderPlus, AlertTriangle, Compass,
  Rocket, RotateCw, Download
} from 'lucide-react';
import { getToken } from '../auth';

export default function FileManagerView() {
  const [currentPath, setCurrentPath] = useState('/opt/uptrix-apps');
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editingFile, setEditingFile] = useState(null);
  const [fileContent, setFileContent] = useState('');
  const [saveStatus, setSaveStatus] = useState('');
  const [customCmd, setCustomCmd] = useState('');
  const [cmdOutput, setCmdOutput] = useState('');
  const [runningCmd, setRunningCmd] = useState(false);

  // Deployments tracking for 1-click redeploy & restart
  const [deployments, setDeployments] = useState([]);
  const [redeploying, setRedeploying] = useState(false);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Create folder modal state
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [createFolderError, setCreateFolderError] = useState('');

  // Download state
  const [downloadModalTarget, setDownloadModalTarget] = useState(null);
  const [excludeModules, setExcludeModules] = useState(true);

  // Toast message
  const [toast, setToast] = useState('');

  const showNotification = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const fetchDeployments = async () => {
    try {
      const res = await fetch('/api/deployments');
      const data = await res.json();
      setDeployments(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Error fetching deployments:', e);
    }
  };

  const fetchFiles = async (dirPath) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/files?path=${encodeURIComponent(dirPath)}`);
      const data = await res.json();
      setFiles(Array.isArray(data) ? data : []);
      setCurrentPath(dirPath);
    } catch (e) {
      console.error(e);
      showNotification('Failed to read folder: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles(currentPath);
    fetchDeployments();
  }, []);

  // Determine active deployment matching currentPath or editingFile
  const activeDeployment = deployments.find(d => {
    const p = (d.deployPath || `/opt/uptrix-apps/${d.name}`).replace(/\/+$/, '').toLowerCase();
    const c = (currentPath || '').replace(/\/+$/, '').toLowerCase();
    const e = (editingFile ? editingFile.path : '').toLowerCase();
    const nameMatch = d.name.toLowerCase();
    return c === p || c.startsWith(p + '/') || p.startsWith(c) || e.includes('/' + nameMatch) || c.includes('/' + nameMatch);
  });

  const isUptrixAppDirectory = currentPath.startsWith('/opt/uptrix-apps/') || currentPath === '/opt/uptrix-apps';

  const handleRestartApp = async (targetOrDep) => {
    const targetPath = typeof targetOrDep === 'string' ? targetOrDep : (targetOrDep?.deployPath || currentPath);
    setRedeploying(true);
    try {
      const res = await fetch('/api/files/restart-app', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetPath, action: 'restart' })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showNotification(`✅ App restarted successfully! Latest code & .env are active.`);
        fetchDeployments();
      } else {
        showNotification(`⚠️ Reload note: ${data.message || data.error || 'Command sent'}`);
      }
    } catch (err) {
      showNotification(`❌ Error restarting app: ${err.message}`);
    } finally {
      setRedeploying(false);
    }
  };

  const handleRedeployApp = async (targetOrDep) => {
    const targetPath = typeof targetOrDep === 'string' ? targetOrDep : (targetOrDep?.deployPath || currentPath);
    setRedeploying(true);
    try {
      const res = await fetch('/api/files/restart-app', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetPath, action: 'redeploy' })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showNotification(`🚀 Redeployment successful! Rebuilt and live on server.`);
        fetchDeployments();
      } else {
        showNotification(`⚠️ Redeploy note: ${data.message || data.error || 'Rebuild complete'}`);
      }
    } catch (err) {
      showNotification(`❌ Error redeploying app: ${err.message}`);
    } finally {
      setRedeploying(false);
    }
  };

  const openFile = async (item) => {
    try {
      const res = await fetch('/api/files/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: item.path })
      });
      const data = await res.json();
      setEditingFile(item);
      setFileContent(data.content || '');
      setSaveStatus('');
    } catch (e) {
      alert('Failed to read file: ' + e.message);
    }
  };

  const saveFile = async () => {
    if (!editingFile) return;
    setSaveStatus('Saving...');
    try {
      const res = await fetch('/api/files/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: editingFile.path, content: fileContent })
      });
      const data = await res.json();
      if (data.success) {
        setSaveStatus('Saved successfully!');
        showNotification(`Saved ${editingFile.name}`);
        setTimeout(() => setSaveStatus(''), 2500);
      } else {
        setSaveStatus('Error: ' + (data.error || 'Failed to save'));
      }
    } catch (e) {
      setSaveStatus('Error saving file: ' + e.message);
    }
  };

  const saveAndRestart = async () => {
    if (!editingFile) return;
    setSaveStatus('Saving & Restarting...');
    try {
      const res = await fetch('/api/files/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: editingFile.path, content: fileContent })
      });
      const data = await res.json();
      if (!data.success) {
        setSaveStatus('Error saving file');
        return;
      }
      setSaveStatus('File saved! Restarting process...');

      await handleRestartApp(editingFile.path);
      setSaveStatus('Live & reloaded!');
      setTimeout(() => setSaveStatus(''), 3000);
    } catch (e) {
      setSaveStatus('Error: ' + e.message);
    }
  };

  const saveAndRedeploy = async () => {
    if (!editingFile) return;
    setSaveStatus('Saving & Redeploying...');
    try {
      const res = await fetch('/api/files/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: editingFile.path, content: fileContent })
      });
      const data = await res.json();
      if (!data.success) {
        setSaveStatus('Error saving file');
        return;
      }
      setSaveStatus('Saved! Rebuilding & redeploying...');

      await handleRedeployApp(editingFile.path);
      setSaveStatus('Redeploy complete!');
      setTimeout(() => setSaveStatus(''), 3000);
    } catch (e) {
      setSaveStatus('Error: ' + e.message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await fetch('/api/files/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetPath: deleteTarget.path })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showNotification(`Successfully deleted "${deleteTarget.name}"`);
        if (editingFile && editingFile.path === deleteTarget.path) {
          setEditingFile(null);
        }
        setDeleteTarget(null);
        fetchFiles(currentPath);
      } else {
        setDeleteError(data.error || 'Failed to delete item.');
      }
    } catch (err) {
      setDeleteError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setCreatingFolder(true);
    setCreateFolderError('');
    try {
      const folderPath = `${currentPath}/${newFolderName.trim()}`.replace(/\/+/g, '/');
      const res = await fetch('/api/files/create-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderPath })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showNotification(`Created folder "${newFolderName.trim()}"`);
        setNewFolderName('');
        setShowNewFolderModal(false);
        fetchFiles(currentPath);
      } else {
        setCreateFolderError(data.error || 'Failed to create folder.');
      }
    } catch (err) {
      setCreateFolderError(err.message);
    } finally {
      setCreatingFolder(false);
    }
  };

  const [downloading, setDownloading] = useState(false);

  const triggerDownload = async (url, filename) => {
    setDownloading(true);
    try {
      const res = await fetch(url);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || errData.message || `Download failed (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename || 'download';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try {
          document.body.removeChild(a);
          window.URL.revokeObjectURL(blobUrl);
        } catch (e) {}
      }, 1000);
      showNotification(`✅ Downloaded "${filename || 'archive'}" successfully!`);
    } catch (err) {
      showNotification(`❌ ${err.message}`);
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadFolder = (folderPath) => {
    const parts = (folderPath || '').replace(/\/+$/, '').split('/').filter(Boolean);
    const name = parts[parts.length - 1] || 'root';
    setDownloadModalTarget({ path: folderPath || currentPath, name, isDir: true });
  };

  const handleConfirmFolderDownload = () => {
    if (!downloadModalTarget) return;
    const target = downloadModalTarget;
    setDownloadModalTarget(null);
    showNotification(`📦 Archiving and downloading "${target.name}.zip"...`);
    const token = getToken();
    const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
    const url = `${apiBase}/api/files/download?path=${encodeURIComponent(target.path)}&excludeModules=${excludeModules ? '1' : '0'}&token=${encodeURIComponent(token)}`;
    triggerDownload(url, `${target.name}.zip`);
  };

  const handleDownloadFile = (item) => {
    showNotification(`Downloading "${item.name}"...`);
    const token = getToken();
    const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
    const url = `${apiBase}/api/files/download?path=${encodeURIComponent(item.path)}&token=${encodeURIComponent(token)}`;
    triggerDownload(url, item.name);
  };

  const goUp = () => {
    const parts = currentPath.split('/').filter(Boolean);
    if (parts.length > 0) {
      parts.pop();
      const parent = '/' + parts.join('/');
      fetchFiles(parent || '/');
    }
  };

  const handleRunCommand = async (e) => {
    e.preventDefault();
    if (!customCmd.trim()) return;
    setRunningCmd(true);
    setCmdOutput('');
    try {
      const res = await fetch('/api/exec', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: customCmd })
      });
      const data = await res.json();
      setCmdOutput(data.stdout || data.stderr || 'Command executed with no output.');
    } catch (err) {
      setCmdOutput('Error: ' + err.message);
    } finally {
      setRunningCmd(false);
    }
  };

  const shortcuts = [
    { label: 'Uptrix Apps', path: '/opt/uptrix-apps' },
    { label: 'Web Root', path: '/var/www' },
    { label: 'Nginx Configs', path: '/etc/nginx/sites-available' },
    { label: 'Home Folders', path: '/home' },
    { label: 'Temp (/tmp)', path: '/tmp' }
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-xl font-semibold text-xs flex items-center gap-2 z-50 animate-bounce">
          <Check size={16} />
          <span>{toast}</span>
        </div>
      )}

      {/* Header Bar */}
      <div className="-mt-3 sm:-mt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FolderTree size={18} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            Remote File Explorer &amp; Server Storage
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Navigate directories, live edit code &amp; .env configs, and instantly deploy or restart services with 1 click.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button 
            onClick={() => handleDownloadFolder(currentPath)}
            title="Download entire current folder as a .zip archive"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-xs"
          >
            <Download size={14} />
            <span>Download Folder</span>
          </button>
          <button 
            onClick={() => setShowNewFolderModal(true)}
            title="Create a new folder in current directory"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
          >
            <FolderPlus size={14} />
            <span>New Folder</span>
          </button>
          <button 
            onClick={goUp} 
            title="Go up one folder"
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs"
          >
            <ArrowUp size={14} />
            <span>Up</span>
          </button>
          <button 
            onClick={() => fetchFiles(currentPath)} 
            title="Refresh"
            className="p-2 rounded-xl bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Quick Jump Shortcuts */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-slate-400 dark:text-slate-500 flex items-center gap-1.5 font-bold uppercase tracking-wider">
          <Compass size={13} />
          Shortcuts:
        </span>
        {shortcuts.map((sc) => {
          const isActive = currentPath.startsWith(sc.path);
          return (
            <button
              key={sc.path}
              type="button"
              onClick={() => fetchFiles(sc.path)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all border ${
                isActive
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/80 shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <Folder size={12} className={isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-amber-500'} />
              <span>{sc.label}</span>
            </button>
          );
        })}
      </div>

      {/* Linked Application Bar (if browsing an application directory) */}
      {(activeDeployment || (isUptrixAppDirectory && currentPath !== '/opt/uptrix-apps')) && (
        <div className="rounded-2xl p-4 bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-transparent border border-indigo-500/25 flex justify-between items-center flex-wrap gap-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <Rocket size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm text-slate-900 dark:text-white">
                  {activeDeployment ? activeDeployment.name : currentPath.split('/').filter(Boolean).pop()}
                </span>
                {activeDeployment && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    Port {activeDeployment.port}
                  </span>
                )}
                <span className="text-xs text-slate-400">
                  {activeDeployment ? `(${activeDeployment.type})` : '(Node.js / PM2)'}
                </span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Modifying files here? Click below to reload changes or re-run a full deployment.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button 
              onClick={() => handleRestartApp(activeDeployment || currentPath)}
              disabled={redeploying}
              title="Quickly restart PM2 process so edited code or .env takes effect immediately"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shadow-xs"
            >
              <RotateCw size={13} className={redeploying ? 'animate-spin' : ''} />
              <span>{redeploying ? 'Processing...' : 'Restart App'}</span>
            </button>

            <button 
              onClick={() => handleRedeployApp(activeDeployment || currentPath)}
              disabled={redeploying}
              title="Pull latest changes, re-install dependencies, rebuild, and reload"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shadow-xs"
            >
              <Rocket size={13} />
              <span>{redeploying ? 'Redeploying...' : 'Redeploy App'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Path Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-sm flex items-center gap-3">
        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider shrink-0">Current Path:</span>
        <input
          type="text"
          value={currentPath}
          onChange={(e) => setCurrentPath(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && fetchFiles(currentPath)}
          className="flex-1 font-mono text-xs sm:text-sm px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
        />
        <button 
          onClick={() => fetchFiles(currentPath)}
          className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shadow-xs"
        >
          Browse
        </button>
      </div>

      {/* Two Column Layout if editing file */}
      <div className={`grid gap-5 ${editingFile ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>
        {/* File Table */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[11px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold">
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4">Permissions</th>
                  <th className="py-3 px-4">Owner</th>
                  <th className="py-3 px-4">Modified</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {files.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center py-10 text-slate-400 dark:text-slate-500">
                      {loading ? 'Reading remote directory...' : 'This directory is currently empty.'}
                    </td>
                  </tr>
                ) : (
                  files.map((item) => (
                    <tr key={item.path} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 flex items-center gap-2.5">
                        {item.isDir ? <Folder size={16} className="text-amber-500 shrink-0" /> : <File size={16} className="text-slate-400 shrink-0" />}
                        <span 
                          onClick={() => item.isDir && fetchFiles(item.path)}
                          title={item.isDir ? 'Click to open folder' : ''}
                          className={`truncate max-w-[200px] ${
                            item.isDir 
                              ? 'font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer hover:underline' 
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {item.name}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400">{item.size}</td>
                      <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400">{item.permissions}</td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{item.owner}</td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{item.modified}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          {item.isDir ? (
                            <>
                              <button 
                                onClick={() => fetchFiles(item.path)}
                                title="Open Folder"
                                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                              >
                                Open
                              </button>
                              <button 
                                onClick={() => handleDownloadFolder(item.path)}
                                title={`Download folder "${item.name}" as .zip`}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
                              >
                                <Download size={12} />
                                <span>Download</span>
                              </button>
                              {currentPath === '/opt/uptrix-apps' && (
                                <button 
                                  onClick={() => handleRestartApp(item.path)}
                                  disabled={redeploying}
                                  title={`Restart app "${item.name}" in PM2`}
                                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-900/40 transition-colors"
                                >
                                  Restart
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <button 
                                onClick={() => openFile(item)}
                                title="Edit File"
                                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
                              >
                                Edit
                              </button>
                              <button 
                                onClick={() => handleDownloadFile(item)}
                                title={`Download file "${item.name}"`}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                              >
                                <Download size={12} />
                                <span>Download</span>
                              </button>
                            </>
                          )}
                          <button 
                            onClick={() => setDeleteTarget(item)}
                            title={item.isDir ? `Delete folder "${item.name}"` : `Delete file "${item.name}"`}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Code Editor Panel */}
        {editingFile && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col gap-3 h-[580px]">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-slate-800 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Edit3 size={16} className="text-indigo-600 dark:text-indigo-400" />
                <span className="font-mono text-xs font-bold text-slate-800 dark:text-white">
                  {editingFile.name}
                </span>
                {saveStatus && (
                  <span className={`text-xs flex items-center gap-1 font-semibold ${
                    saveStatus.includes('Error') ? 'text-rose-500' : 'text-emerald-500'
                  }`}>
                    <Check size={13} /> {saveStatus}
                  </span>
                )}
              </div>

              {/* Action Buttons: Save, Save & Restart, Save & Redeploy, Close */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button 
                  onClick={saveFile}
                  disabled={redeploying}
                  title="Save changes to VPS file"
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors shadow-xs"
                >
                  <Save size={12} />
                  <span>Save</span>
                </button>

                <button 
                  onClick={saveAndRestart}
                  disabled={redeploying}
                  title="Save file and immediately restart the app process"
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shadow-xs"
                >
                  <RotateCw size={12} className={redeploying ? 'animate-spin' : ''} />
                  <span>{redeploying ? 'Reloading...' : 'Save & Restart'}</span>
                </button>

                <button 
                  onClick={saveAndRedeploy}
                  disabled={redeploying}
                  title="Save file and trigger full build and restart"
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shadow-xs"
                >
                  <Rocket size={12} />
                  <span>Redeploy</span>
                </button>

                <button 
                  onClick={() => setEditingFile(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <textarea
              value={fileContent}
              onChange={(e) => setFileContent(e.target.value)}
              placeholder="File content..."
              spellCheck={false}
              className="flex-1 w-full bg-[#070a12] text-slate-200 font-mono text-xs p-4 rounded-xl border border-slate-800 resize-none focus:outline-none focus:ring-1 focus:ring-indigo-500 leading-relaxed"
            />
          </div>
        )}
      </div>

      {/* Quick Bash Command Runner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Terminal size={16} className="text-emerald-500" />
          <span className="text-sm font-bold text-slate-900 dark:text-white">Execute One-Off Command</span>
        </div>

        <form onSubmit={handleRunCommand} className="flex gap-2">
          <input
            type="text"
            placeholder="e.g. pm2 status, nginx -t, ufw status, df -h, ls -la /opt/uptrix-apps..."
            value={customCmd}
            onChange={(e) => setCustomCmd(e.target.value)}
            className="flex-1 font-mono text-xs sm:text-sm px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
          <button 
            type="submit" 
            disabled={runningCmd}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-xs"
          >
            {runningCmd ? 'Running...' : 'Execute'}
          </button>
        </form>

        {cmdOutput && (
          <pre className="p-3.5 rounded-xl bg-[#070a12] border border-slate-800 font-mono text-xs text-sky-400 max-h-40 overflow-y-auto whitespace-pre-wrap">
            {cmdOutput}
          </pre>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-scaleUp">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500">
                  <AlertTriangle size={18} />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Delete {deleteTarget.isDir ? 'Folder' : 'File'}?
                </h3>
              </div>
              <button 
                type="button" 
                onClick={() => { setDeleteTarget(null); setDeleteError(''); }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-3.5">
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                Are you sure you want to permanently delete the {deleteTarget.isDir ? 'folder' : 'file'}{' '}
                <strong className="text-slate-900 dark:text-white">"{deleteTarget.name}"</strong>
                {deleteTarget.isDir ? ' and all files/subdirectories inside it' : ''}?
              </p>

              <div className="p-3 rounded-xl bg-rose-50/50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 font-mono text-xs text-rose-700 dark:text-rose-300 break-all">
                {deleteTarget.path}
              </div>

              {deleteError && (
                <div className="p-3 rounded-xl bg-rose-100 dark:bg-rose-950 border border-rose-300 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {deleteError}
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex justify-end gap-2.5">
              <button 
                type="button" 
                onClick={() => { setDeleteTarget(null); setDeleteError(''); }}
                disabled={deleting}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors shadow-xs"
              >
                Cancel
              </button>
              <button 
                type="button" 
                onClick={handleDelete}
                disabled={deleting}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 transition-colors shadow-xs"
              >
                {deleting ? 'Deleting...' : `Delete ${deleteTarget.isDir ? 'Folder' : 'File'}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Folder Modal */}
      {showNewFolderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-scaleUp">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-500">
                  <FolderPlus size={18} />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Create New Folder</h3>
              </div>
              <button 
                type="button" 
                onClick={() => { setShowNewFolderModal(false); setCreateFolderError(''); }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateFolder}>
              <div className="p-6 space-y-3.5">
                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1.5">
                    Folder Location
                  </label>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-600 dark:text-slate-400 break-all">
                    {currentPath}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1.5">
                    New Folder Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. backend, logs, my-folder"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    autoFocus
                    className="w-full px-3.5 py-2 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-xs"
                  />
                </div>

                {createFolderError && (
                  <div className="p-3 rounded-xl bg-rose-100 dark:bg-rose-950 border border-rose-300 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                    {createFolderError}
                  </div>
                )}
              </div>

              <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex justify-end gap-2.5">
                <button 
                  type="button" 
                  onClick={() => { setShowNewFolderModal(false); setCreateFolderError(''); }}
                  disabled={creatingFolder}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors shadow-xs"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={creatingFolder || !newFolderName.trim()}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-xs"
                >
                  {creatingFolder ? 'Creating...' : 'Create Folder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Download Folder as ZIP Modal */}
      {downloadModalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/80 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Download size={16} />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Download Folder as ZIP
                </h3>
              </div>
              <button 
                onClick={() => setDownloadModalTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 flex flex-col gap-4">
              <div>
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1.5">
                  Folder Path
                </label>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-700 dark:text-slate-300 break-all font-semibold">
                  {downloadModalTarget.path}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/50 flex flex-col gap-2">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={excludeModules}
                    onChange={(e) => setExcludeModules(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 dark:border-slate-700"
                  />
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white block">
                      Exclude heavy dependencies &amp; cache (Recommended)
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                      Skips <code>node_modules</code>, <code>.git</code>, <code>__pycache__</code>, and log files for a compact zip and fast download.
                    </span>
                  </div>
                </label>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                ⚡ The server will package this folder on the fly into <strong>{downloadModalTarget.name}.zip</strong> and stream directly to your browser.
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex justify-end gap-2.5">
              <button 
                type="button" 
                onClick={() => setDownloadModalTarget(null)}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors shadow-xs"
              >
                Cancel
              </button>
              <button 
                type="button"
                onClick={handleConfirmFolderDownload}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-all shadow-xs"
              >
                <Download size={14} />
                <span>Download .ZIP</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
