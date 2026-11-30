import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ScrollText,
  RotateCw,
  Search,
  X,
  Terminal,
  Download,
  Play,
  Pause,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  FileCode2,
  Activity,
  Copy,
  Check,
  ArrowDown
} from 'lucide-react';

// ── Log line classification ──────────────────────────────────────────
function classifyLine(line) {
  const trimmed = line.trim();
  const lower = trimmed.toLowerCase();

  if (trimmed.startsWith('═══') && trimmed.endsWith('═══')) return 'section';

  // Stack trace frames and Prisma/Node error metadata lines
  if (
    (trimmed.startsWith('at ') && (trimmed.includes('(') || trimmed.includes('/'))) ||
    trimmed.startsWith('code: ') ||
    trimmed.startsWith('clientVersion: ') ||
    trimmed.startsWith('meta: ') ||
    trimmed === '}'
  ) {
    return 'stack';
  }

  // Error
  if (
    lower.includes('error') ||
    lower.includes('❌') ||
    lower.includes('exception') ||
    lower.includes('fatal') ||
    lower.includes('p2021') ||
    lower.includes('prisma:error') ||
    lower.includes('does not exist') ||
    lower.includes('unhandled') ||
    lower.includes('enoent') ||
    lower.includes('econnrefused') ||
    (lower.startsWith('invalid `') && lower.includes('invocation'))
  ) {
    return 'error';
  }

  // Warning
  if (lower.includes('warn') || lower.includes('⚠️') || lower.includes('deprecat')) return 'warn';

  // Success / healthy
  if (
    lower.includes('✅') ||
    lower.includes('listening on') ||
    lower.includes('connected and ready') ||
    lower.includes('running on http') ||
    lower.includes('online') ||
    lower.includes('finished:') ||
    lower.includes('200 ok')
  ) {
    return 'success';
  }

  // Info / lifecycle
  if (
    lower.includes('info') ||
    lower.includes('🚀') ||
    lower.includes('[redis]') ||
    lower.includes('[event') ||
    lower.includes('get ') ||
    lower.includes('post ') ||
    trimmed.startsWith('>')
  ) {
    return 'info';
  }

  return 'default';
}

// ── Collapse consecutive duplicate lines ─────────────────────────────
function collapseLines(lines) {
  const collapsed = [];
  let i = 0;
  while (i < lines.length) {
    const current = lines[i];
    // Collapse consecutive blank lines to a single blank line
    if (!current.trim()) {
      while (i < lines.length && !lines[i].trim()) i++;
      if (collapsed.length > 0) collapsed.push({ text: '', count: 1 });
      continue;
    }
    let count = 1;
    while (i + count < lines.length && lines[i + count] === current) {
      count++;
    }
    collapsed.push({ text: current, count });
    i += count;
  }
  return collapsed;
}

// ── Group stack trace frames under their parent error ────────────────
function groupEntries(collapsed) {
  const groups = [];
  let current = null;

  for (const entry of collapsed) {
    const kind = classifyLine(entry.text);
    if (kind === 'stack') {
      if (current && current.stack) {
        current.stack.push(entry);
      } else {
        groups.push({ ...entry, kind, stack: null });
      }
    } else if (!entry.text.trim() && current && current.kind === 'error') {
      // Skip blank lines directly inside an active error block so stack traces attach cleanly
      continue;
    } else {
      current = { ...entry, kind, stack: kind === 'error' ? [] : null };
      groups.push(current);
    }
  }
  return groups;
}

// ── Highlight search query matches ───────────────────────────────────
function HighlightText({ text, query }) {
  if (!query || !query.trim()) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === query.toLowerCase() ? (
      <mark key={i} className="bg-cyan-500/35 text-white rounded-xs px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

// ── Badge component ──────────────────────────────────────────────────
function LevelBadge({ kind }) {
  const styles = {
    error: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
    warn: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    success: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    info: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
  };
  const labels = { error: 'ERR', warn: 'WRN', success: 'OK', info: 'INF' };
  if (!styles[kind]) return null;
  return (
    <span className={`inline-flex items-center px-1.5 py-0 rounded text-[9px] font-extrabold tracking-wider border leading-tight mr-2 mt-[3px] shrink-0 uppercase ${styles[kind]}`}>
      {labels[kind]}
    </span>
  );
}

// ── Single log entry with optional collapsible stack trace ───────────
function LogEntry({ entry, lineNum, searchTerm }) {
  const [expanded, setExpanded] = useState(false);
  const hasStack = entry.stack && entry.stack.length > 0;

  if (entry.kind === 'section') {
    const label = entry.text.replace(/^═══\s*/, '').replace(/\s*═══$/, '');
    const isErrSection = label.includes('stderr');
    return (
      <div className="flex items-center gap-2 my-2.5 pt-1 select-none">
        <div className={`h-px flex-1 ${isErrSection ? 'bg-rose-900/60' : 'bg-slate-800'}`} />
        <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
          isErrSection
            ? 'bg-rose-950/50 text-rose-400 border-rose-800/60'
            : 'bg-slate-900 text-cyan-400 border-slate-700/80'
        }`}>
          {label}
        </span>
        <div className={`h-px flex-1 ${isErrSection ? 'bg-rose-900/60' : 'bg-slate-800'}`} />
      </div>
    );
  }

  if (!entry.text.trim()) {
    return <div className="h-1.5" />;
  }

  const lineStyles = {
    error: 'text-rose-300 bg-rose-950/25 border-l-2 border-rose-500/60 pl-1.5',
    warn: 'text-amber-300 bg-amber-950/15 border-l-2 border-amber-500/40 pl-1.5',
    success: 'text-emerald-400',
    info: 'text-sky-300',
    default: 'text-slate-300',
    stack: 'text-slate-500 pl-6',
  };

  return (
    <div>
      <div className={`flex items-start py-[1px] rounded-sm hover:bg-slate-900/50 transition-colors ${lineStyles[entry.kind] || lineStyles.default}`}>
        {/* Line number */}
        <span className="w-9 shrink-0 text-right pr-3 text-[10px] text-slate-600 select-none font-mono tabular-nums leading-relaxed">
          {lineNum}
        </span>

        {/* Badge + Content */}
        <div className="flex-1 min-w-0 flex items-start">
          <LevelBadge kind={entry.kind} />

          {hasStack && (
            <button
              onClick={() => setExpanded(!expanded)}
              title={expanded ? 'Collapse stack trace' : `Expand ${entry.stack.length} stack frame(s)`}
              className="mr-1.5 mt-0.5 inline-flex items-center gap-0.5 text-[10px] text-slate-400 hover:text-white bg-slate-800/80 border border-slate-700/80 rounded px-1 py-0 transition-colors shrink-0"
            >
              {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
              <span>{entry.stack.length}</span>
            </button>
          )}

          <span className="break-all leading-relaxed">
            <HighlightText text={entry.text} query={searchTerm} />
            {entry.count > 1 && (
              <span className="ml-2 inline-flex items-center px-1.5 py-0 rounded text-[9px] font-bold bg-slate-700/60 text-slate-300 border border-slate-600/50">
                ×{entry.count}
              </span>
            )}
          </span>
        </div>
      </div>

      {/* Collapsed stack trace */}
      {hasStack && expanded && (
        <div className="ml-9 pl-4 border-l border-rose-900/40 my-0.5 bg-slate-950/40 py-1 rounded-r">
          {entry.stack.map((frame, idx) => (
            <div key={idx} className="text-slate-400 text-[11px] leading-relaxed py-[0.5px] break-all">
              <HighlightText text={frame.text} query={searchTerm} />
              {frame.count > 1 && (
                <span className="ml-1 text-[9px] text-slate-500">(×{frame.count})</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main Component ───────────────────────────────────────────────────
export default function ApplicationLogsView({ deployments = [], onOpenTerminalWithCmd }) {
  const [selectedAppId, setSelectedAppId] = useState(() => deployments[0]?.id || 'all');
  const [logMode, setLogMode] = useState('runtime');
  const [levelFilter, setLevelFilter] = useState('all'); // 'all' | 'error' | 'warn'
  const [lineCount, setLineCount] = useState(100);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [logsOutput, setLogsOutput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lastFetched, setLastFetched] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [isPinnedBottom, setIsPinnedBottom] = useState(true);

  const logContainerRef = useRef(null);

  useEffect(() => {
    if (deployments.length === 0) {
      if (selectedAppId !== 'all') setSelectedAppId('all');
      return;
    }
    if (!selectedAppId || (selectedAppId !== 'all' && !deployments.some(d => d.id === selectedAppId))) {
      setSelectedAppId(deployments[0].id);
    }
  }, [deployments, selectedAppId]);

  const selectedApp = selectedAppId === 'all'
    ? { id: 'all', name: 'All Applications', port: 'All' }
    : (deployments.find(d => d.id === selectedAppId) || deployments[0]);

  const fetchLogs = async (appId = selectedAppId, lines = lineCount) => {
    if (!appId) return;

    if (logMode === 'build' && appId !== 'all') {
      const app = deployments.find(d => d.id === appId);
      const buildLogs = app?.logs && app.logs.length > 0
        ? app.logs.slice(-lines).join('\n')
        : 'No build pipeline logs recorded for this deployment.';
      setLogsOutput(buildLogs);
      setLastFetched(new Date());
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/deployments/${appId}/runtime-logs?lines=${lines}`);
      const data = await res.json();
      if (data.success) {
        setLogsOutput(data.output || 'No output recorded.');
        setLastFetched(new Date());
      } else {
        setErrorMsg(data.message || 'Failed to fetch application logs');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Connection error while fetching logs');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedAppId) fetchLogs(selectedAppId, lineCount);
  }, [selectedAppId, lineCount, logMode]);

  useEffect(() => {
    if (!autoRefresh || !selectedAppId || logMode !== 'runtime') return;
    const interval = setInterval(() => fetchLogs(selectedAppId, lineCount), 5000);
    return () => clearInterval(interval);
  }, [autoRefresh, selectedAppId, lineCount, logMode]);

  // Smart auto-scroll: only scroll to bottom when user is already pinned to the bottom
  useEffect(() => {
    if (isPinnedBottom && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logsOutput, isPinnedBottom]);

  const handleScroll = () => {
    const el = logContainerRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    setIsPinnedBottom(nearBottom);
  };

  const scrollToBottom = () => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
      setIsPinnedBottom(true);
    }
  };

  const handleCopy = async () => {
    if (!logsOutput) return;
    try {
      await navigator.clipboard.writeText(logsOutput);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownload = () => {
    if (!logsOutput) return;
    const blob = new Blob([logsOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedApp?.name || 'app'}-${logMode}.log`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenTerminal = () => {
    if (!onOpenTerminalWithCmd) return;
    if (selectedAppId === 'all') onOpenTerminalWithCmd('pm2 logs');
    else if (selectedApp) onOpenTerminalWithCmd(`pm2 logs ${selectedApp.name}`);
  };

  // ── Parse, filter, collapse, group ─────────────────────────────────
  const allGrouped = useMemo(() => {
    const rawLines = logsOutput ? logsOutput.split('\n') : [];
    const filtered = searchTerm.trim()
      ? rawLines.filter(line => line.toLowerCase().includes(searchTerm.toLowerCase()))
      : rawLines;
    return groupEntries(collapseLines(filtered));
  }, [logsOutput, searchTerm]);

  const stats = useMemo(() => {
    let errors = 0, warns = 0;
    for (const e of allGrouped) {
      if (e.kind === 'error') errors++;
      if (e.kind === 'warn') warns++;
    }
    return { errors, warns };
  }, [allGrouped]);

  const visibleEntries = useMemo(() => {
    if (levelFilter === 'all') return allGrouped;
    return allGrouped.filter(e => e.kind === levelFilter || e.kind === 'section');
  }, [allGrouped, levelFilter]);

  const rawLineCount = logsOutput ? logsOutput.split('\n').length : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Row 1: Page Header */}
      <div className="-mt-3 sm:-mt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ScrollText size={18} className="text-cyan-600 dark:text-cyan-400 shrink-0" />
            Live Application Logs
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time stdout, stderr, and PM2 runtime log streams for deployed applications.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          {logMode === 'runtime' && (
            <button
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border shadow-sm transition-all ${
                autoRefresh
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {autoRefresh ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Live</span>
                </>
              ) : (
                <>
                  <Play size={12} className="fill-current" />
                  <span>Paused</span>
                </>
              )}
            </button>
          )}

          <button
            onClick={() => fetchLogs()}
            disabled={isLoading}
            title="Refresh logs now"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-all disabled:opacity-50"
          >
            <RotateCw size={13} className={isLoading ? 'animate-spin text-cyan-500' : 'text-slate-500 dark:text-slate-400'} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {onOpenTerminalWithCmd && (
            <button
              onClick={handleOpenTerminal}
              title="Open interactive PM2 stream in Web Terminal"
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20 transition-all"
            >
              <Terminal size={13} />
              <span>Terminal</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Controls Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 shadow-sm flex flex-wrap items-center gap-2.5">
        {/* App Selector */}
        <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
          <select
            value={selectedAppId}
            onChange={(e) => {
              setSelectedAppId(e.target.value);
              setIsPinnedBottom(true);
            }}
            className="w-full appearance-none pl-3 pr-8 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 cursor-pointer"
          >
            <option value="all">⚡ All Applications (Combined)</option>
            {deployments.map((app) => (
              <option key={app.id} value={app.id}>
                {app.name} (:{app.port || 3000})
              </option>
            ))}
          </select>
          <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
        </div>

        {/* Mode Toggle */}
        <div className="flex bg-slate-100 dark:bg-slate-800/90 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 text-xs">
          <button
            onClick={() => setLogMode('runtime')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
              logMode === 'runtime'
                ? 'bg-white dark:bg-slate-900 text-cyan-600 dark:text-cyan-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Activity size={12} />
            <span>Runtime</span>
          </button>
          {selectedAppId !== 'all' && (
            <button
              onClick={() => setLogMode('build')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                logMode === 'build'
                  ? 'bg-white dark:bg-slate-900 text-cyan-600 dark:text-cyan-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileCode2 size={12} />
              <span>Build</span>
            </button>
          )}
        </div>

        {/* Line Count */}
        <div className="flex bg-slate-100 dark:bg-slate-800/90 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 text-xs">
          {[50, 100, 250, 500].map((num) => (
            <button
              key={num}
              onClick={() => setLineCount(num)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                lineCount === num
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {num}
            </button>
          ))}
        </div>

        {/* Right utility actions */}
        <div className="flex items-center gap-1.5 ml-auto">
          <button
            onClick={handleCopy}
            disabled={!logsOutput}
            title="Copy all logs to clipboard"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors disabled:opacity-40"
          >
            {copied ? <Check size={12} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={12} />}
            <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            onClick={handleDownload}
            disabled={!logsOutput}
            title="Download .log file"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors disabled:opacity-40"
          >
            <Download size={12} />
            <span className="hidden sm:inline">Download</span>
          </button>
        </div>
      </div>

      {/* Terminal Container */}
      <div className="bg-[#070a12] border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col relative">
        {/* Header Bar */}
        <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-4 flex-wrap select-none">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
            </div>
            <span className="font-mono text-xs font-bold text-slate-200">
              {selectedAppId === 'all' ? 'pm2 logs (all)' : `pm2 logs ${selectedApp?.name || ''}`}
            </span>
            <span className="text-[10px] font-mono text-cyan-400 bg-cyan-950/60 px-1.5 py-0.5 rounded border border-cyan-800/60">
              {logMode === 'runtime' ? 'stdout + stderr' : 'build pipeline'}
            </span>

            {/* Clickable Level Filter Pills */}
            <div className="flex items-center gap-1 ml-1">
              <button
                onClick={() => setLevelFilter('all')}
                className={`text-[10px] font-bold px-2 py-0.5 rounded border transition-colors ${
                  levelFilter === 'all'
                    ? 'bg-slate-700 text-white border-slate-600'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                All
              </button>
              {stats.errors > 0 && (
                <button
                  onClick={() => setLevelFilter(levelFilter === 'error' ? 'all' : 'error')}
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border transition-colors ${
                    levelFilter === 'error'
                      ? 'bg-rose-600 text-white border-rose-500'
                      : 'bg-rose-950/50 text-rose-400 border-rose-800/50 hover:bg-rose-900/60'
                  }`}
                >
                  {stats.errors} error{stats.errors > 1 ? 's' : ''}
                </button>
              )}
              {stats.warns > 0 && (
                <button
                  onClick={() => setLevelFilter(levelFilter === 'warn' ? 'all' : 'warn')}
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border transition-colors ${
                    levelFilter === 'warn'
                      ? 'bg-amber-600 text-white border-amber-500'
                      : 'bg-amber-950/50 text-amber-400 border-amber-800/50 hover:bg-amber-900/60'
                  }`}
                >
                  {stats.warns} warn{stats.warns > 1 ? 's' : ''}
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
              <input
                type="text"
                placeholder="Filter logs..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-7 pr-6 py-1 rounded-lg text-xs bg-slate-950 border border-slate-800 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 w-36 sm:w-48 font-mono"
              />
              {searchTerm && (
                <button onClick={() => setSearchTerm('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white">
                  <X size={12} />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
              <span className={`w-1.5 h-1.5 rounded-full ${autoRefresh && logMode === 'runtime' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400'}`} />
              <span className="hidden sm:inline">
                {logMode === 'runtime' ? (autoRefresh ? 'Live' : 'Paused') : 'Static'}
              </span>
            </div>
          </div>
        </div>

        {/* Log Content */}
        <div
          ref={logContainerRef}
          onScroll={handleScroll}
          className="p-3 sm:p-4 h-[520px] overflow-y-auto font-mono text-xs text-slate-300 selection:bg-cyan-500/30 selection:text-white"
        >
          {errorMsg ? (
            <div className="flex items-center gap-2 text-rose-400 p-3 rounded-lg bg-rose-950/30 border border-rose-900/50">
              <AlertCircle size={16} />
              <span>{errorMsg}</span>
            </div>
          ) : visibleEntries.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-2">
              <ScrollText size={28} className="text-slate-600" />
              <p className="text-sm">{searchTerm ? `No lines match "${searchTerm}"` : 'Waiting for log output...'}</p>
            </div>
          ) : (
            visibleEntries.map((entry, idx) => (
              <LogEntry key={idx} entry={entry} lineNum={idx + 1} searchTerm={searchTerm} />
            ))
          )}
        </div>

        {/* Jump to Bottom Floating Button (appears when user scrolls up) */}
        {!isPinnedBottom && (
          <button
            onClick={scrollToBottom}
            className="absolute bottom-11 right-5 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-cyan-600 hover:bg-cyan-500 text-white shadow-lg border border-cyan-400/40 transition-all z-10"
          >
            <ArrowDown size={12} />
            <span>Latest</span>
          </button>
        )}

        {/* Footer */}
        <div className="px-4 py-2 bg-slate-900/90 border-t border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-500">
          <div className="flex items-center gap-3">
            <span>{visibleEntries.length} entries ({rawLineCount} raw lines)</span>
            {levelFilter !== 'all' && <span className="text-rose-400">showing {levelFilter}s only</span>}
            {searchTerm && <span className="text-cyan-500">filtered by &quot;{searchTerm}&quot;</span>}
          </div>
          <div>{lastFetched && `Last sync: ${lastFetched.toLocaleTimeString()}`}</div>
        </div>
      </div>
    </div>
  );
}
