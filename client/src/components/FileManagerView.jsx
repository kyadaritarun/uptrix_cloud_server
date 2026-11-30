import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  FolderTree,
  File,
  Folder,
  Edit3,
  Save,
  X,
  ArrowUp,
  ArrowLeft,
  RefreshCw,
  Check,
  Trash2,
  FolderPlus,
  FilePlus,
  Upload,
  AlertTriangle,
  Compass,
  Rocket,
  RotateCw,
  Download,
  Search,
  Maximize2,
  Minimize2,
  Eye,
  EyeOff,
  Lock,
  Shield,
  ArrowUpDown,
  ChevronRight,
  FileCode2
} from 'lucide-react';
import { getToken } from '../auth';
import PaginationBar from './PaginationBar';

function formatBytes(input) {
  const bytes = Number(input);
  if (!Number.isFinite(bytes) || bytes < 0) return String(input || '—');
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = bytes / 1024;
  let u = 0;
  while (val >= 1024 && u < units.length - 1) {
    val /= 1024;
    u++;
  }
  return `${val >= 10 ? val.toFixed(1) : val.toFixed(1)} ${units[u]}`;
}

function maskEnvText(content) {
  return String(content || '')
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return line;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) return line;
      const key = line.slice(0, eqIdx + 1);
      const val = line.slice(eqIdx + 1).trim();
      return val ? `${key}••••••••••••` : key;
    })
    .join('\n');
}

function parseOctalToMatrix(modeStr = '0644') {
  const clean = String(modeStr).replace(/\D/g, '').padStart(3, '0').slice(-3);
  const decode = (digit) => {
    const n = parseInt(digit, 10) || 0;
    return { r: !!(n & 4), w: !!(n & 2), x: !!(n & 1) };
  };
  return {
    owner: decode(clean[0]),
    group: decode(clean[1]),
    others: decode(clean[2])
  };
}

function matrixToOctal(matrix) {
  const encode = (g) => (g.r ? 4 : 0) + (g.w ? 2 : 0) + (g.x ? 1 : 0);
  return `0${encode(matrix.owner)}${encode(matrix.group)}${encode(matrix.others)}`;
}

export default function FileManagerView() {
  const [currentPath, setCurrentPath] = useState('/opt/uptrix-apps');
  const [history, setHistory] = useState([]);

  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState('');

  // Filter, sort, selection & pagination
  const [search, setSearch] = useState('');
  const [showDotfiles, setShowDotfiles] = useState(true);
  const [sortBy, setSortBy] = useState('name'); // 'name' | 'size' | 'modified'
  const [selectedPaths, setSelectedPaths] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(15);

  // Code Editor state
  const [editingFile, setEditingFile] = useState(null);
  const [fileContent, setFileContent] = useState('');
  const [originalFileContent, setOriginalFileContent] = useState('');
  const [saveStatus, setSaveStatus] = useState('');
  const [maskSecrets, setMaskSecrets] = useState(false);
  const [editorExpanded, setEditorExpanded] = useState(false);
  const [unsavedConfirm, setUnsavedConfirm] = useState(null); // { action: 'close' | 'open', item? }
  const lineNumRef = useRef(null);

  // Upload & Drag-and-drop state
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Redeploy status
  const [redeploying, setRedeploying] = useState(false);

  // Modals
  const [deleteTargets, setDeleteTargets] = useState(null); // array of items
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [createFolderError, setCreateFolderError] = useState('');

  const [showNewFileModal, setShowNewFileModal] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [creatingFile, setCreatingFile] = useState(false);
  const [createFileError, setCreateFileError] = useState('');

  const [chmodTarget, setChmodTarget] = useState(null);
  const [chmodOctal, setChmodOctal] = useState('0644');
  const [chmodSaving, setChmodSaving] = useState(false);
  const [chmodError, setChmodError] = useState('');

  const [downloadModalTarget, setDownloadModalTarget] = useState(null);
  const [excludeModules, setExcludeModules] = useState(true);
  const [downloading, setDownloading] = useState(false);

  // Toast
  const [toast, setToast] = useState(null); // { msg, type: 'success' | 'error' }

  const showNotification = useCallback((msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const fetchFiles = async (dirPath, { recordHistory = true } = {}) => {
    const cleanTarget = String(dirPath || '/').replace(/\/+/g, '/') || '/';
    setLoading(true);
    setListError('');
    try {
      const res = await fetch(`/api/files?path=${encodeURIComponent(cleanTarget)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Cannot browse ${cleanTarget}`);
      }
      if (recordHistory && cleanTarget !== currentPath) {
        setHistory((prev) => [...prev.slice(-15), currentPath]);
      }
      setFiles(Array.isArray(data) ? data : []);
      setCurrentPath(cleanTarget);
      setSelectedPaths([]);
      setCurrentPage(1);
    } catch (e) {
      setListError(e.message || 'Failed to read directory');
      showNotification(e.message || 'Failed to read folder', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles(currentPath, { recordHistory: false });
  }, []);

  const handleRestartApp = async (targetPath = currentPath) => {
    setRedeploying(true);
    try {
      const res = await fetch('/api/files/restart-app', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetPath, action: 'restart' })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showNotification('App restarted cleanly. Code & .env updates are active.');
      } else {
        showNotification(data.message || data.error || 'Restart command completed', 'error');
      }
    } catch (err) {
      showNotification(`Error restarting app: ${err.message}`, 'error');
    } finally {
      setRedeploying(false);
    }
  };

  const handleRedeployApp = async (targetPath = currentPath) => {
    setRedeploying(true);
    try {
      const res = await fetch('/api/files/restart-app', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetPath, action: 'redeploy' })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showNotification('Redeployment completed and live on server.');
      } else {
        showNotification(data.message || data.error || 'Redeploy finished with warnings', 'error');
      }
    } catch (err) {
      showNotification(`Error redeploying app: ${err.message}`, 'error');
    } finally {
      setRedeploying(false);
    }
  };

  const isDirty = Boolean(editingFile && fileContent !== originalFileContent);

  const performOpenFile = async (item) => {
    try {
      const res = await fetch('/api/files/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: item.path })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Failed to read ${item.name}`);
      }
      const text = data.content ?? '';
      setEditingFile(item);
      setFileContent(text);
      setOriginalFileContent(text);
      setSaveStatus('');
      setMaskSecrets(false);
    } catch (e) {
      showNotification(e.message || 'Failed to read file', 'error');
    }
  };

  const openFile = (item) => {
    if (isDirty && editingFile?.path !== item.path) {
      setUnsavedConfirm({ action: 'open', item });
      return;
    }
    performOpenFile(item);
  };

  const requestCloseEditor = () => {
    if (isDirty) {
      setUnsavedConfirm({ action: 'close' });
      return;
    }
    setEditingFile(null);
    setEditorExpanded(false);
  };

  const saveFile = useCallback(async () => {
    if (!editingFile || maskSecrets) return false;
    setSaveStatus('Saving...');
    try {
      const res = await fetch('/api/files/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: editingFile.path, content: fileContent })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setOriginalFileContent(fileContent);
        setSaveStatus('Saved');
        showNotification(`Saved ${editingFile.name}`);
        fetchFiles(currentPath, { recordHistory: false });
        setTimeout(() => setSaveStatus(''), 2500);
        return true;
      }
      const msg = data.error || 'Failed to save';
      setSaveStatus(`Error: ${msg}`);
      showNotification(msg, 'error');
      return false;
    } catch (e) {
      setSaveStatus(`Error: ${e.message}`);
      showNotification(e.message, 'error');
      return false;
    }
  }, [editingFile, fileContent, maskSecrets, currentPath, showNotification]);

  // Ctrl+S / Cmd+S inside editor
  useEffect(() => {
    if (!editingFile) return undefined;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveFile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingFile, saveFile]);

  const saveAndRestart = async () => {
    const ok = await saveFile();
    if (!ok) return;
    await handleRestartApp(editingFile.path);
  };

  const saveAndRedeploy = async () => {
    const ok = await saveFile();
    if (!ok) return;
    await handleRedeployApp(editingFile.path);
  };

  const uploadFileList = async (fileList) => {
    const items = Array.from(fileList || []);
    if (items.length === 0) return;
    setUploading(true);
    let successCount = 0;

    try {
      for (const file of items) {
        if (file.size > 25 * 1024 * 1024) {
          showNotification(`Skipped ${file.name} (exceeds 25 MB limit)`, 'error');
          continue;
        }
        const dataBase64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const str = String(reader.result || '');
            resolve(str.includes(',') ? str.split(',')[1] : '');
          };
          reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
          reader.readAsDataURL(file);
        });

        const res = await fetch('/api/files/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dirPath: currentPath, fileName: file.name, dataBase64 })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || `Failed to upload ${file.name}`);
        }
        successCount++;
      }
      if (successCount > 0) {
        showNotification(`Uploaded ${successCount} file${successCount > 1 ? 's' : ''} to ${currentPath}`);
        fetchFiles(currentPath, { recordHistory: false });
      }
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async () => {
    if (!deleteTargets || deleteTargets.length === 0) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const targetPaths = deleteTargets.map((t) => t.path);
      const res = await fetch('/api/files/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetPaths })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showNotification(
          deleteTargets.length === 1
            ? `Deleted "${deleteTargets[0].name}"`
            : `Deleted ${deleteTargets.length} items`
        );
        if (editingFile && targetPaths.includes(editingFile.path)) {
          setEditingFile(null);
          setEditorExpanded(false);
        }
        setDeleteTargets(null);
        setSelectedPaths([]);
        fetchFiles(currentPath, { recordHistory: false });
      } else {
        setDeleteError(data.error || 'Failed to delete item(s).');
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
        fetchFiles(currentPath, { recordHistory: false });
      } else {
        setCreateFolderError(data.error || 'Failed to create folder.');
      }
    } catch (err) {
      setCreateFolderError(err.message);
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleCreateFile = async (e) => {
    e.preventDefault();
    if (!newFileName.trim()) return;
    setCreatingFile(true);
    setCreateFileError('');
    try {
      const cleanName = newFileName.trim().replace(/[/\\]/g, '');
      const filePath = `${currentPath}/${cleanName}`.replace(/\/+/g, '/');
      const res = await fetch('/api/files/create-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath, content: '' })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showNotification(`Created file "${cleanName}"`);
        setNewFileName('');
        setShowNewFileModal(false);
        await fetchFiles(currentPath, { recordHistory: false });
        openFile({ name: cleanName, path: filePath, isDir: false });
      } else {
        setCreateFileError(data.error || 'Failed to create file.');
      }
    } catch (err) {
      setCreateFileError(err.message);
    } finally {
      setCreatingFile(false);
    }
  };

  const handleChmodSubmit = async (e) => {
    e.preventDefault();
    if (!chmodTarget) return;
    setChmodSaving(true);
    setChmodError('');
    try {
      const res = await fetch('/api/files/chmod', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetPath: chmodTarget.path, mode: chmodOctal })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update permissions');
      }
      setChmodTarget(null);
      showNotification(`Updated permissions of "${chmodTarget.name}" to ${chmodOctal}`);
      fetchFiles(currentPath, { recordHistory: false });
    } catch (err) {
      setChmodError(err.message);
    } finally {
      setChmodSaving(false);
    }
  };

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
      showNotification(`Downloaded "${filename || 'archive'}" successfully`);
    } catch (err) {
      showNotification(err.message, 'error');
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
    showNotification(`Archiving "${target.name}.zip"...`);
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

  const goBack = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    fetchFiles(prev, { recordHistory: false });
  };

  const goUp = () => {
    const parts = currentPath.split('/').filter(Boolean);
    if (parts.length > 0) {
      parts.pop();
      fetchFiles('/' + parts.join('/'));
    }
  };

  // Filtered + Sorted items (folders always first)
  const processedFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = (files || []).filter((item) => {
      if (!showDotfiles && item.name.startsWith('.')) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.owner && item.owner.toLowerCase().includes(q)) ||
        (item.octalPerms && item.octalPerms.includes(q))
      );
    });

    return [...filtered].sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      if (sortBy === 'size') {
        const sizeA = a.dirSizeBytes ?? a.sizeBytes ?? (Number(a.size) || 0);
        const sizeB = b.dirSizeBytes ?? b.sizeBytes ?? (Number(b.size) || 0);
        return sizeB - sizeA;
      }
      if (sortBy === 'modified') {
        return String(b.modified || '').localeCompare(String(a.modified || ''));
      }
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }, [files, search, showDotfiles, sortBy]);

  const totalPages = Math.max(1, Math.ceil(processedFiles.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedFiles = processedFiles.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  const allOnPageSelected =
    paginatedFiles.length > 0 && paginatedFiles.every((f) => selectedPaths.includes(f.path));

  const toggleSelectAllOnPage = () => {
    if (allOnPageSelected) {
      const pageSet = new Set(paginatedFiles.map((f) => f.path));
      setSelectedPaths((prev) => prev.filter((p) => !pageSet.has(p)));
    } else {
      const next = new Set(selectedPaths);
      paginatedFiles.forEach((f) => next.add(f.path));
      setSelectedPaths(Array.from(next));
    }
  };

  const toggleSelectItem = (path) => {
    setSelectedPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const breadcrumbs = useMemo(() => {
    const parts = currentPath.split('/').filter(Boolean);
    const list = [{ label: '/', path: '/' }];
    let acc = '';
    for (const part of parts) {
      acc += `/${part}`;
      list.push({ label: part, path: acc });
    }
    return list;
  }, [currentPath]);

  const shortcuts = [
    { label: 'Apps Root', path: '/opt/uptrix-apps' },
    { label: 'Web Root (/var/www)', path: '/var/www' },
    { label: 'Nginx Sites', path: '/etc/nginx/sites-available' },
    { label: 'System Logs (/var/log)', path: '/var/log' },
    { label: 'Home', path: '/home' },
    { label: 'Temp', path: '/tmp' }
  ];

  const chmodMatrix = useMemo(() => parseOctalToMatrix(chmodOctal), [chmodOctal]);
  const isEnvFile = Boolean(editingFile?.name?.startsWith('.env'));
  const displayedCode = isEnvFile && maskSecrets ? maskEnvText(fileContent) : fileContent;
  const lineCount = Math.max(1, displayedCode.split('\n').length);

  return (
    <div
      className="flex flex-col gap-5 relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer?.files?.length) {
          uploadFileList(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden Upload Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => uploadFileList(e.target.files)}
      />

      {/* Drag & Drop Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-indigo-950/50 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white dark:bg-slate-900 border-2 border-dashed border-indigo-500 rounded-3xl px-10 py-8 text-center shadow-2xl">
            <Upload size={34} className="mx-auto text-indigo-600 dark:text-indigo-400 mb-3 animate-bounce" />
            <div className="text-base font-bold text-slate-900 dark:text-white">
              Drop files to upload to <span className="font-mono text-indigo-600 dark:text-indigo-400">{currentPath}</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Transfers securely over SFTP (up to 25 MB per file)
            </p>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 px-4 py-3 rounded-xl shadow-2xl font-semibold text-xs flex items-center gap-2 z-50 border ${
            toast.type === 'error'
              ? 'bg-rose-600 text-white border-rose-500'
              : 'bg-slate-900 dark:bg-slate-800 text-white border-slate-700'
          }`}
        >
          {toast.type === 'error' ? <AlertTriangle size={15} className="text-rose-200" /> : <Check size={15} className="text-emerald-400" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* 1. Compact SaaS Header + Primary Actions */}
      <div className="-mt-3 sm:-mt-4 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <FolderTree size={20} />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Remote File Explorer &amp; Server Storage
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Browse directories, analyze disk usage, upload configs, live edit code &amp; .env secrets, and deploy.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs disabled:opacity-50"
          >
            <Upload size={13} className={uploading ? 'animate-pulse text-indigo-500' : 'text-slate-500'} />
            <span>{uploading ? 'Uploading...' : 'Upload Files'}</span>
          </button>

          <button
            type="button"
            onClick={() => { setCreateFileError(''); setShowNewFileModal(true); }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs"
          >
            <FilePlus size={13} className="text-slate-500" />
            <span>New File</span>
          </button>

          <button
            type="button"
            onClick={() => { setCreateFolderError(''); setShowNewFolderModal(true); }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
          >
            <FolderPlus size={13} />
            <span>New Folder</span>
          </button>

          <button
            type="button"
            disabled={downloading}
            onClick={() => handleDownloadFolder(currentPath)}
            title="Download current directory as a .zip archive"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-xs disabled:opacity-50"
          >
            <Download size={13} />
            <span>Download Zip</span>
          </button>
        </div>
      </div>

      {/* 2. Navigation, Shortcuts & Breadcrumb Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col gap-3">
        {/* Shortcuts row */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-1 font-bold uppercase tracking-wider mr-1">
            <Compass size={12} />
            Shortcuts:
          </span>
          {shortcuts.map((sc) => {
            const isActive = currentPath === sc.path || currentPath.startsWith(`${sc.path}/`);
            return (
              <button
                key={sc.path}
                type="button"
                onClick={() => fetchFiles(sc.path)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all border ${
                  isActive
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/80 shadow-2xs'
                    : 'bg-slate-50/70 dark:bg-slate-950/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Folder size={11} className={isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-amber-500'} />
                <span>{sc.label}</span>
              </button>
            );
          })}
        </div>

        {/* Breadcrumb + Search + Dotfiles + Sort Bar */}
        <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={goBack}
              disabled={history.length === 0}
              title="Back"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 shrink-0 transition"
            >
              <ArrowLeft size={14} />
            </button>
            <button
              type="button"
              onClick={goUp}
              disabled={currentPath === '/'}
              title="Parent directory"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 shrink-0 transition"
            >
              <ArrowUp size={14} />
            </button>

            <div className="flex items-center gap-1 flex-wrap min-w-0 flex-1 px-2.5 py-1 rounded-lg bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.path}>
                  {idx > 0 && <ChevronRight size={12} className="text-slate-400 shrink-0" />}
                  <button
                    type="button"
                    onClick={() => fetchFiles(crumb.path)}
                    className={`px-1.5 py-0.5 rounded font-mono text-xs transition ${
                      idx === breadcrumbs.length - 1
                        ? 'font-bold text-slate-900 dark:text-white'
                        : 'text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    {crumb.label}
                  </button>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 sm:w-48">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                placeholder="Filter files..."
                className="w-full pl-8 pr-6 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => { setSearch(''); setCurrentPage(1); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => { setShowDotfiles((v) => !v); setCurrentPage(1); }}
              title="Toggle hidden dotfiles (.env, .gitignore)"
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                showDotfiles
                  ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                  : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${showDotfiles ? 'bg-indigo-500' : 'bg-slate-400'}`} />
              <span>Dotfiles</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const order = ['name', 'size', 'modified'];
                setSortBy(order[(order.indexOf(sortBy) + 1) % order.length]);
              }}
              title={`Sorting by ${sortBy} (click to cycle)`}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <ArrowUpDown size={12} className="text-slate-400" />
              <span className="capitalize">{sortBy}</span>
            </button>

            <button
              type="button"
              onClick={() => fetchFiles(currentPath, { recordHistory: false })}
              title="Refresh directory"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin text-indigo-500' : ''} />
            </button>
          </div>
        </div>
      </div>

      {/* Directory Read Error Banner */}
      {listError && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle size={15} className="text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="font-medium">{listError}</span>
          </div>
          <button type="button" onClick={() => setListError('')} className="text-rose-500 hover:text-rose-700">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Bulk Selection Bar */}
      {selectedPaths.length > 0 && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-xs">
          <span className="font-bold text-indigo-900 dark:text-indigo-200">
            {selectedPaths.length} item{selectedPaths.length > 1 ? 's' : ''} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const targets = files.filter((f) => selectedPaths.includes(f.path));
                if (targets.length > 0) {
                  setDeleteError('');
                  setDeleteTargets(targets);
                }
              }}
              className="flex items-center gap-1 px-3 py-1 rounded-lg font-bold bg-rose-600 text-white hover:bg-rose-700 transition"
            >
              <Trash2 size={12} />
              <span>Delete Selected</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedPaths([])}
              className="px-2.5 py-1 rounded-lg font-semibold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* 4. Split File Table + Pro Code Editor Drawer */}
      <div className={`grid gap-5 ${editingFile && !editorExpanded ? 'grid-cols-1 xl:grid-cols-12' : 'grid-cols-1'}`}>
        {/* File Explorer Table */}
        <div className={`${editingFile && !editorExpanded ? 'xl:col-span-6' : ''} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden flex flex-col`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-cyan-100 dark:from-sky-950/80 dark:via-blue-950/80 dark:to-cyan-950/80 border-b border-sky-200 dark:border-sky-800/80 text-[10px] uppercase tracking-wider text-sky-900 dark:text-sky-200 font-bold whitespace-nowrap">
                  <th className="py-2.5 pl-4 pr-2 w-8">
                    <input
                      type="checkbox"
                      checked={allOnPageSelected}
                      onChange={toggleSelectAllOnPage}
                      aria-label="Select all on page"
                      className="rounded border-sky-400 text-indigo-600 focus:ring-indigo-500"
                    />
                  </th>
                  <th className="py-2.5 px-3">Name</th>
                  <th className="py-2.5 px-3">Size</th>
                  <th className="py-2.5 px-3">Perms</th>
                  <th className="py-2.5 px-3">Owner</th>
                  <th className="py-2.5 px-3">Modified</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {paginatedFiles.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="text-center py-12 text-slate-400 dark:text-slate-500">
                      {loading
                        ? 'Reading remote directory...'
                        : search
                          ? `No files matching "${search}" in this directory.`
                          : 'This directory is currently empty.'}
                    </td>
                  </tr>
                ) : (
                  paginatedFiles.map((item) => {
                    const isSensitiveEnv = !item.isDir && item.name.startsWith('.env');
                    const isEditingThis = editingFile?.path === item.path;
                    const measuredSize = item.dirSizeBytes;
                    const displaySize = item.isDir
                      ? (measuredSize ? formatBytes(measuredSize) : 'Folder')
                      : formatBytes(item.sizeBytes ?? item.size);
                    const octal = item.octalPerms || '';
                    const isLockedPerms = octal === '0600' || octal === '0400';

                    return (
                      <tr
                        key={item.path}
                        className={`transition-colors ${
                          isEditingThis
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                            : isSensitiveEnv
                              ? 'bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/30'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 pl-4 pr-2">
                          <input
                            type="checkbox"
                            checked={selectedPaths.includes(item.path)}
                            onChange={() => toggleSelectItem(item.path)}
                            aria-label={`Select ${item.name}`}
                            className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {item.isDir ? (
                              <Folder size={16} className="text-amber-500 shrink-0" />
                            ) : isSensitiveEnv ? (
                              <Lock size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                            ) : (
                              <FileCode2 size={15} className="text-slate-400 shrink-0" />
                            )}
                            <button
                              type="button"
                              onClick={() => (item.isDir ? fetchFiles(item.path) : openFile(item))}
                              className={`truncate max-w-[190px] text-left ${
                                item.isDir
                                  ? 'font-bold text-indigo-600 dark:text-indigo-400 hover:underline'
                                  : isSensitiveEnv
                                    ? 'font-bold text-amber-900 dark:text-amber-200 hover:underline'
                                    : 'font-semibold text-slate-800 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400'
                              }`}
                            >
                              {item.name}
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                          <span className={item.isDir && measuredSize ? 'font-bold text-sky-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'}>
                            {displaySize}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setChmodError('');
                              setChmodOctal(octal || (item.isDir ? '0755' : '0644'));
                              setChmodTarget(item);
                            }}
                            title={`Permissions: ${item.permissions} (click to edit chmod)`}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition ${
                              isLockedPerms
                                ? 'bg-amber-100/80 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                                : 'bg-slate-100/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                            }`}
                          >
                            {octal || item.permissions}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {item.owner}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap font-mono text-[11px]">
                          {item.modified}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1 justify-end">
                            {item.isDir ? (
                              <button
                                type="button"
                                onClick={() => fetchFiles(item.path)}
                                title="Open folder"
                                className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                              >
                                Open
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openFile(item)}
                                title="Edit file in browser"
                                className="p-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition"
                              >
                                <Edit3 size={13} />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => (item.isDir ? handleDownloadFolder(item.path) : handleDownloadFile(item))}
                              title={item.isDir ? 'Download folder as ZIP' : 'Download file'}
                              className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition"
                            >
                              <Download size={13} />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError('');
                                setDeleteTargets([item]);
                              }}
                              title="Delete"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <PaginationBar
            totalItems={processedFiles.length}
            currentPage={safePage}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={setItemsPerPage}
          />
        </div>

        {/* Pro Dark-Slate In-Browser Code Editor Drawer */}
        {editingFile && (
          <div
            className={`${
              editorExpanded
                ? 'fixed inset-4 z-40 shadow-2xl'
                : 'xl:col-span-6 h-[580px]'
            } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden flex flex-col`}
          >
            {/* Editor Top Title Bar */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/70 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                  <Edit3 size={14} />
                </div>
                <span className="font-mono text-xs sm:text-[13px] font-bold text-slate-800 dark:text-white truncate">
                  {editingFile.name}
                </span>
                {isDirty ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shrink-0">
                    Unsaved
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                    {saveStatus || 'Saved'}
                  </span>
                )}
                <span className="hidden sm:inline-flex text-[10px] font-mono text-slate-400 dark:text-slate-500 ml-1 shrink-0">
                  {lineCount} lines
                </span>
              </div>

              {/* Window Controls (always pinned top-right) */}
              <div className="flex items-center gap-1.5 shrink-0">
                {isEnvFile && (
                  <button
                    type="button"
                    onClick={() => setMaskSecrets((v) => !v)}
                    title="Mask sensitive values when presenting or screen-sharing"
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap ${
                      maskSecrets
                        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
                    }`}
                  >
                    {maskSecrets ? <EyeOff size={12} /> : <Eye size={12} />}
                    <span>Mask Secrets</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setEditorExpanded((v) => !v)}
                  title={editorExpanded ? 'Exit fullscreen' : 'Expand editor'}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  {editorExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>

                <button
                  type="button"
                  onClick={requestCloseEditor}
                  title="Close editor"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Editor Action Toolbar */}
            <div className="px-4 py-2 bg-slate-50/70 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <span className="font-mono text-[10.5px] text-slate-400 dark:text-slate-500 truncate max-w-[220px]" title={editingFile.path}>
                {editingFile.path}
              </span>

              <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                <button
                  type="button"
                  onClick={saveFile}
                  disabled={redeploying || maskSecrets}
                  title="Save changes (Ctrl+S)"
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition shadow-2xs disabled:opacity-50 whitespace-nowrap"
                >
                  <Save size={12} />
                  <span>Save (Ctrl+S)</span>
                </button>

                <button
                  type="button"
                  onClick={saveAndRestart}
                  disabled={redeploying || maskSecrets}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition shadow-2xs disabled:opacity-50 whitespace-nowrap"
                >
                  <RotateCw size={12} className={redeploying ? 'animate-spin' : ''} />
                  <span>Save &amp; Restart</span>
                </button>

                <button
                  type="button"
                  onClick={saveAndRedeploy}
                  disabled={redeploying || maskSecrets}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition shadow-2xs disabled:opacity-50 whitespace-nowrap"
                >
                  <Rocket size={12} />
                  <span>Redeploy</span>
                </button>
              </div>
            </div>

            {maskSecrets && isEnvFile && (
              <div className="mx-4 mt-3 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-medium text-amber-800 dark:text-amber-300 flex items-center justify-between">
                <span>Secrets masked in read-only view. Disable Mask Secrets to edit &amp; save values.</span>
                <button type="button" onClick={() => setMaskSecrets(false)} className="font-bold underline ml-2 shrink-0">
                  Unmask
                </button>
              </div>
            )}

            {/* Dark Code Canvas with Synchronized Line Numbers */}
            <div className="p-3 flex-1 min-h-0 flex">
              <div
                style={{ colorScheme: 'dark' }}
                className="flex-1 min-h-0 flex rounded-xl bg-[#070a12] border border-slate-800 overflow-hidden"
              >
                <div
                  ref={lineNumRef}
                  aria-hidden="true"
                  className="py-3.5 pb-6 px-3 text-right select-none bg-[#0b101b] border-r border-slate-800/80 text-slate-600 font-mono text-xs leading-[20px] tabular-nums overflow-hidden min-w-[42px]"
                >
                  {Array.from({ length: lineCount }, (_, idx) => (
                    <div key={idx}>{idx + 1}</div>
                  ))}
                </div>

                <textarea
                  value={displayedCode}
                  readOnly={maskSecrets}
                  onChange={(e) => setFileContent(e.target.value)}
                  onScroll={(e) => {
                    if (lineNumRef.current) lineNumRef.current.scrollTop = e.target.scrollTop;
                  }}
                  placeholder="File content..."
                  spellCheck={false}
                  wrap="off"
                  className="flex-1 bg-transparent text-slate-200 font-mono text-xs leading-[20px] px-4 py-3.5 pb-6 resize-none focus:outline-none overflow-auto whitespace-pre"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* --- MODALS --- */}

      {/* Unsaved Changes Confirmation Modal */}
      {unsavedConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={18} className="text-amber-500" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Unsaved Changes</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              You have unsaved edits in <strong>{editingFile?.name}</strong>. Save your changes before continuing?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setUnsavedConfirm(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = unsavedConfirm;
                  setUnsavedConfirm(null);
                  if (next.action === 'close') {
                    setEditingFile(null);
                    setEditorExpanded(false);
                  } else if (next.action === 'open' && next.item) {
                    performOpenFile(next.item);
                  }
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={async () => {
                  const next = unsavedConfirm;
                  const saved = await saveFile();
                  if (!saved) return;
                  setUnsavedConfirm(null);
                  if (next.action === 'close') {
                    setEditingFile(null);
                    setEditorExpanded(false);
                  } else if (next.action === 'open' && next.item) {
                    performOpenFile(next.item);
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Save &amp; Continue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTargets && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500">
                  <AlertTriangle size={18} />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Delete {deleteTargets.length === 1 ? (deleteTargets[0].isDir ? 'Folder' : 'File') : `${deleteTargets.length} Items`}?
                </h3>
              </div>
              <button type="button" onClick={() => { setDeleteTargets(null); setDeleteError(''); }} className="p-1 text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                This permanently removes the selected item(s) from the server:
              </p>
              <div className="p-3 rounded-xl bg-rose-50/50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 font-mono text-xs text-rose-700 dark:text-rose-300 max-h-32 overflow-y-auto space-y-1">
                {deleteTargets.map((t) => (
                  <div key={t.path} className="truncate">{t.path}</div>
                ))}
              </div>
              {deleteError && (
                <div className="p-3 rounded-xl bg-rose-100 dark:bg-rose-950 border border-rose-300 text-xs text-rose-700 dark:text-rose-300">
                  {deleteError}
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => { setDeleteTargets(null); setDeleteError(''); }}
                disabled={deleting}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Folder Modal */}
      {showNewFolderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-500">
                  <FolderPlus size={18} />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Create New Folder</h3>
              </div>
              <button type="button" onClick={() => setShowNewFolderModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateFolder}>
              <div className="p-6 space-y-3.5">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-600 dark:text-slate-400 break-all">
                  {currentPath}
                </div>
                <input
                  type="text"
                  placeholder="e.g. backend, uploads, scripts"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  autoFocus
                  className="w-full px-3.5 py-2 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                {createFolderError && (
                  <div className="p-3 rounded-xl bg-rose-100 dark:bg-rose-950 border border-rose-300 text-xs text-rose-700 dark:text-rose-300">
                    {createFolderError}
                  </div>
                )}
              </div>
              <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewFolderModal(false)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={creatingFolder || !newFolderName.trim()} className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50">
                  {creatingFolder ? 'Creating...' : 'Create Folder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New File Modal */}
      {showNewFileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500">
                  <FilePlus size={18} />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Create New File</h3>
              </div>
              <button type="button" onClick={() => setShowNewFileModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateFile}>
              <div className="p-6 space-y-3.5">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-600 dark:text-slate-400 break-all">
                  {currentPath}
                </div>
                <input
                  type="text"
                  placeholder="e.g. .env, nginx.conf, Dockerfile, ecosystem.config.js"
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  autoFocus
                  className="w-full px-3.5 py-2 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                {createFileError && (
                  <div className="p-3 rounded-xl bg-rose-100 dark:bg-rose-950 border border-rose-300 text-xs text-rose-700 dark:text-rose-300">
                    {createFileError}
                  </div>
                )}
              </div>
              <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewFileModal(false)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={creatingFile || !newFileName.trim()} className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50">
                  {creatingFile ? 'Creating...' : 'Create & Open'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Chmod Permissions Modal */}
      {chmodTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Shield size={17} className="text-amber-500" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Permissions ({chmodTarget.name})
                </h3>
              </div>
              <button type="button" onClick={() => setChmodTarget(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleChmodSubmit}>
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  {['owner', 'group', 'others'].map((scope) => (
                    <div key={scope} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="font-bold uppercase text-[10px] tracking-wider text-slate-400">{scope}</div>
                      {[
                        { key: 'r', label: 'Read (4)' },
                        { key: 'w', label: 'Write (2)' },
                        { key: 'x', label: 'Exec (1)' }
                      ].map((bit) => (
                        <label key={bit.key} className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={chmodMatrix[scope][bit.key]}
                            onChange={(e) => {
                              const next = {
                                ...chmodMatrix,
                                [scope]: { ...chmodMatrix[scope], [bit.key]: e.target.checked }
                              };
                              setChmodOctal(matrixToOctal(next));
                            }}
                            className="rounded text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>{bit.label}</span>
                        </label>
                      ))}
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">Presets:</span>
                    {['0600', '0644', '0755'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setChmodOctal(preset)}
                        className={`px-2 py-1 rounded-lg font-mono text-xs font-bold border ${
                          chmodOctal === preset
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={chmodOctal}
                    onChange={(e) => setChmodOctal(e.target.value)}
                    maxLength={4}
                    className="w-20 px-2.5 py-1 rounded-lg font-mono text-xs font-bold text-center bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                {chmodError && (
                  <div className="p-3 rounded-xl bg-rose-100 dark:bg-rose-950 border border-rose-300 text-xs text-rose-700 dark:text-rose-300">
                    {chmodError}
                  </div>
                )}
              </div>
              <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex justify-end gap-2">
                <button type="button" onClick={() => setChmodTarget(null)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={chmodSaving} className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50">
                  {chmodSaving ? 'Applying...' : `Apply chmod ${chmodOctal}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Download Folder as ZIP Modal */}
      {downloadModalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/80 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Download size={16} />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Download Folder as ZIP</h3>
              </div>
              <button type="button" onClick={() => setDownloadModalTarget(null)} className="p-1 text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 flex flex-col gap-4">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-700 dark:text-slate-300 break-all font-semibold">
                {downloadModalTarget.path}
              </div>

              <label className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/50 flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-200">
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
                    Skips <code>node_modules</code>, <code>.git</code>, <code>__pycache__</code>, and log files for a compact archive.
                  </span>
                </div>
              </label>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex justify-end gap-2.5">
              <button type="button" onClick={() => setDownloadModalTarget(null)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                Cancel
              </button>
              <button type="button" onClick={handleConfirmFolderDownload} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700">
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
