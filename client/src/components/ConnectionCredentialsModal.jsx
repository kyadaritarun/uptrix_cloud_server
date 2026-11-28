import React, { useState } from 'react';
import { 
  X, Check, Copy, Database, Server, Key, Eye, EyeOff, 
  ExternalLink, FileText, CheckCircle2, ShieldCheck, HelpCircle, Sparkles
} from 'lucide-react';

export default function ConnectionCredentialsModal({ isOpen, onClose, server, vpsHost }) {
  const [copiedKey, setCopiedKey] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [notesStatus, setNotesStatus] = useState(null); // 'saving', 'saved', 'error'
  const [showGuide, setShowGuide] = useState(false);

  if (!isOpen || !server) return null;

  const host = vpsHost && vpsHost !== 'demo.uptrix.internal' ? vpsHost : 'your-server-ip';
  
  // Extract port from ports string e.g. "0.0.0.0:5432->5432/tcp" or "5432->5432"
  const extractPort = (portsStr, defaultPort) => {
    if (!portsStr || portsStr === 'none') return defaultPort;
    const match = portsStr.match(/(?:0\.0\.0\.0:)?(\d+)->/);
    return match ? match[1] : defaultPort;
  };

  const isPostgres = server.image?.includes('postgres') || server.name?.includes('postgres') || !!server.dbConfig;
  const isPgAdmin = server.image?.includes('pgadmin') || server.name?.includes('pgadmin') || !!server.pgadminConfig;

  // DB Variables (Priority: server.dbConfig -> fallback based on server parameters)
  const dbHost = server.dbConfig?.DB_HOST || host;
  const dbPort = server.dbConfig?.DB_PORT || extractPort(server.ports, '5432');
  const dbName = server.dbConfig?.DB_NAME || 'postgres';
  const dbUser = server.dbConfig?.DB_USER || 'postgres';
  const dbPassword = server.dbConfig?.DB_PASSWORD || '<your-db-password>';
  const databaseUrl = server.dbConfig?.DATABASE_URL || `postgresql://${dbUser}:${dbPassword}@${dbHost}:${dbPort}/${dbName}`;

  // pgAdmin Variables
  const pgadminPort = extractPort(server.ports, '5050');
  const pgadminUrl = server.pgadminConfig?.url || `http://${host}:${pgadminPort}`;
  const pgadminEmail = server.pgadminConfig?.email || server.pgadminEmail || 'admin@uptrix.internal';
  const pgadminPassword = server.pgadminConfig?.password || server.pgadminPassword || '<your-pgadmin-password>';

  // Construct complete .env snippet
  let envSnippet = '';
  if (isPostgres) {
    envSnippet = `# ----------------------------------------
# PostgreSQL Database Connection (.env)
# Container: ${server.name} (${server.serverMode === 'prod' ? 'Production' : 'Test Sandbox'})
# ----------------------------------------
DB_HOST=${dbHost}
DB_NAME=${dbName}
DB_PASSWORD=${dbPassword}
DB_PORT=${dbPort}
DB_USER=${dbUser}
DATABASE_URL=${databaseUrl}
`;
  } else if (isPgAdmin) {
    envSnippet = `# ----------------------------------------
# pgAdmin 4 Web GUI Credentials (.env)
# Container: ${server.name}
# ----------------------------------------
PGADMIN_URL=${pgadminUrl}
PGADMIN_DEFAULT_EMAIL=${pgadminEmail}
PGADMIN_DEFAULT_PASSWORD=${pgadminPassword}

# Default Target PostgreSQL connection:
DB_HOST=${dbHost}
DB_PORT=5432
DB_NAME=postgres
DB_USER=postgres
DB_PASSWORD=<your-db-password>
DATABASE_URL=postgresql://postgres:<your-db-password>@${dbHost}:5432/postgres
`;
  } else {
    const mainPort = extractPort(server.ports, '8080');
    envSnippet = `# ----------------------------------------
# Container Environment Details (.env)
# Container: ${server.name}
# ----------------------------------------
CONTAINER_NAME=${server.name}
HOST_IP=${host}
CONTAINER_PORT=${mainPort}
URL=http://${host}:${mainPort}
`;
  }

  const handleCopy = (text, key) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSaveToNotes = async () => {
    setNotesStatus('saving');
    try {
      const res = await fetch('/api/notes-txt/append', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snippet: envSnippet })
      });
      const data = await res.json();
      if (data.success) {
        setNotesStatus('saved');
        setTimeout(() => setNotesStatus(null), 3000);
      } else {
        setNotesStatus('error');
        setTimeout(() => setNotesStatus(null), 3000);
      }
    } catch (e) {
      setNotesStatus('error');
      setTimeout(() => setNotesStatus(null), 3000);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-slate-800 dark:text-slate-100 animate-scaleUp max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/80">
              <Database size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Database &amp; Server Connection Keys
                </h3>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider border ${
                  server.serverMode === 'prod' || server.isProd
                    ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                    : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                }`}>
                  {server.serverMode === 'prod' || server.isProd ? 'Production Server' : 'Test Sandbox'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                {server.name} • {server.image}
              </p>
            </div>
          </div>

          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Success Banner */}
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
            <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-900 dark:text-emerald-200">
              <span className="font-bold">Server launched and operational!</span> Use the standard environment keys below in your application's <code className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 font-mono font-semibold">.env</code> file or pgAdmin interface to connect immediately.
            </div>
          </div>

          {/* pgAdmin Web GUI Card if applicable */}
          {isPgAdmin && (
            <div className="p-4 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ExternalLink size={16} className="text-blue-600 dark:text-blue-400" />
                  <span className="text-xs font-bold text-blue-900 dark:text-blue-300">pgAdmin 4 Web GUI</span>
                </div>
                <a 
                  href={pgadminUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition"
                >
                  <ExternalLink size={13} />
                  <span>Open pgAdmin Web GUI</span>
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-100 dark:border-blue-900/40">
                  <span className="text-slate-400 text-[11px] block font-medium">Login Email:</span>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate">{pgadminEmail}</span>
                    <button 
                      onClick={() => handleCopy(pgadminEmail, 'pgEmail')}
                      className="text-slate-400 hover:text-blue-600 transition"
                      title="Copy email"
                    >
                      {copiedKey === 'pgEmail' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                    </button>
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-100 dark:border-blue-900/40">
                  <span className="text-slate-400 text-[11px] block font-medium">Login Password:</span>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate">{pgadminPassword}</span>
                    <button 
                      onClick={() => handleCopy(pgadminPassword, 'pgPass')}
                      className="text-slate-400 hover:text-blue-600 transition"
                      title="Copy password"
                    >
                      {copiedKey === 'pgPass' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Complete .env Code Snippet Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Key size={14} className="text-indigo-600 dark:text-indigo-400" />
                <span>Application .env Snippet</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveToNotes}
                  disabled={notesStatus === 'saving'}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition"
                  title="Append to notes.txt in NovaClouds"
                >
                  <FileText size={13} className="text-amber-500" />
                  <span>
                    {notesStatus === 'saving' ? 'Saving...' : notesStatus === 'saved' ? 'Saved to notes.txt!' : 'Save to notes.txt'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopy(envSnippet, 'fullSnippet')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs transition"
                >
                  {copiedKey === 'fullSnippet' ? (
                    <>
                      <Check size={14} />
                      <span>Copied .env!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={14} />
                      <span>Copy .env</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Code Block */}
            <div className="relative group rounded-xl overflow-hidden border border-slate-800 bg-slate-950 font-mono text-xs">
              <div className="flex items-center justify-between px-3.5 py-1.5 bg-slate-900 border-b border-slate-800 text-[11px] text-slate-400">
                <span>.env</span>
                <span className="text-[10px] text-emerald-400 font-semibold uppercase tracking-wider">Ready to Paste</span>
              </div>
              <pre className="p-4 text-emerald-400 whitespace-pre overflow-x-auto leading-relaxed selection:bg-emerald-950 selection:text-white">
                {envSnippet}
              </pre>
            </div>
          </div>

          {/* Individual Parameters Key-Value Breakdown */}
          {isPostgres && (
            <div className="space-y-2 pt-1">
              <label className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                Individual Database Parameters
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* DB_HOST */}
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400">DB_HOST (Public IP / Local)</span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{dbHost}</span>
                      <span className="text-[10px] text-slate-500 font-mono">/ 127.0.0.1</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button 
                      onClick={() => handleCopy('127.0.0.1', 'dbHostLocal')}
                      className="px-1.5 py-1 rounded text-[10px] font-mono text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      title="Copy 127.0.0.1 (for local pgAdmin on VPS)"
                    >
                      {copiedKey === 'dbHostLocal' ? <Check size={12} className="text-emerald-500 inline" /> : '127.0.0.1'}
                    </button>
                    <button 
                      onClick={() => handleCopy(dbHost, 'dbHost')}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white dark:hover:bg-slate-800 transition"
                      title="Copy Public IP"
                    >
                      {copiedKey === 'dbHost' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                    </button>
                  </div>
                </div>

                {/* DB_PORT */}
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400">DB_PORT</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 block mt-0.5">{dbPort}</span>
                  </div>
                  <button 
                    onClick={() => handleCopy(dbPort, 'dbPort')}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white dark:hover:bg-slate-800 transition"
                    title="Copy DB_PORT"
                  >
                    {copiedKey === 'dbPort' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                  </button>
                </div>

                {/* DB_NAME */}
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400">DB_NAME</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 block mt-0.5">{dbName}</span>
                  </div>
                  <button 
                    onClick={() => handleCopy(dbName, 'dbName')}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white dark:hover:bg-slate-800 transition"
                    title="Copy DB_NAME"
                  >
                    {copiedKey === 'dbName' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                  </button>
                </div>

                {/* DB_USER */}
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400">DB_USER</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 block mt-0.5">{dbUser}</span>
                  </div>
                  <button 
                    onClick={() => handleCopy(dbUser, 'dbUser')}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white dark:hover:bg-slate-800 transition"
                    title="Copy DB_USER"
                  >
                    {copiedKey === 'dbUser' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                  </button>
                </div>

                {/* DB_PASSWORD */}
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex items-center justify-between text-xs sm:col-span-2">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400">DB_PASSWORD</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 block mt-0.5">
                      {showPassword ? dbPassword : '••••••••••••'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button 
                      onClick={() => setShowPassword(!showPassword)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button 
                      onClick={() => handleCopy(dbPassword, 'dbPassword')}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white dark:hover:bg-slate-800 transition"
                      title="Copy DB_PASSWORD"
                    >
                      {copiedKey === 'dbPassword' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                    </button>
                  </div>
                </div>

                {/* DATABASE_URL */}
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex items-center justify-between text-xs sm:col-span-2">
                  <div className="truncate pr-2">
                    <span className="text-[10px] uppercase font-bold text-slate-400">DATABASE_URL (Connection String)</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 block mt-0.5 truncate">{databaseUrl}</span>
                  </div>
                  <button 
                    onClick={() => handleCopy(databaseUrl, 'dbUrl')}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white dark:hover:bg-slate-800 transition shrink-0"
                    title="Copy DATABASE_URL"
                  >
                    {copiedKey === 'dbUrl' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* pgAdmin Connection Instructions Dropdown */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowGuide(!showGuide)}
              className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between text-left text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition"
            >
              <div className="flex items-center gap-2">
                <HelpCircle size={15} className="text-indigo-600 dark:text-indigo-400" />
                <span>How to connect pgAdmin 4 to this PostgreSQL server</span>
              </div>
              <span className="text-indigo-600 dark:text-indigo-400 font-semibold">{showGuide ? 'Hide' : 'View Guide'}</span>
            </button>

            {showGuide && (
              <div className="p-4 bg-white dark:bg-slate-900 space-y-3 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800">
                <ol className="list-decimal list-inside space-y-2 leading-relaxed">
                  <li>
                    Log into the <strong>pgAdmin Web GUI</strong> (at port 5050 with your admin email and password).
                  </li>
                  <li>
                    In the left navigation sidebar, right-click on <strong>Servers</strong> &gt; <strong>Register</strong> &gt; <strong>Server...</strong>
                  </li>
                  <li>
                    Under the <strong>General</strong> tab, type a Name (e.g. <code className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Uptrix Postgres</code>).
                  </li>
                  <li>
                    Under the <strong>Connection</strong> tab, enter:
                    <div className="mt-2 pl-4 space-y-1 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                      <div>• Host name/address: <strong className="text-indigo-600 dark:text-indigo-400">{dbHost}</strong> (or <strong className="text-indigo-600 dark:text-indigo-400">127.0.0.1</strong> if pgAdmin is hosted on this same VPS)</div>
                      <div>• Port: <strong className="text-indigo-600 dark:text-indigo-400">{dbPort}</strong></div>
                      <div>• Maintenance database: <strong className="text-indigo-600 dark:text-indigo-400">{dbName}</strong></div>
                      <div>• Username: <strong className="text-indigo-600 dark:text-indigo-400">{dbUser}</strong></div>
                      <div>• Password: <strong className="text-indigo-600 dark:text-indigo-400">{dbPassword}</strong></div>
                    </div>
                  </li>
                  <li>
                    Click <strong>Save</strong>. pgAdmin will connect and display all your databases, tables, schemas, and query tools!
                  </li>
                </ol>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck size={14} className="text-emerald-500" />
            <span>Connection credentials stored securely on VPS</span>
          </div>

          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 dark:hover:bg-slate-600 transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
