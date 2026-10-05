import React, { useState, useEffect } from 'react';
import { 
  X, Boxes, Check, Database, Server, Shield, Sparkles, Key, Mail, Lock, 
  ExternalLink, Settings, ChevronDown, Sliders
} from 'lucide-react';

// Strong random password (letters + digits only, so it is safe in URLs and shell commands).
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const generatePassword = (length = 20) => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
};

export default function CreateTestServerModal({ isOpen, onClose, onCreate, vpsHost, existingServers = [] }) {
  const host = vpsHost && vpsHost !== 'demo.uptrix.internal' ? vpsHost : 'your-server-ip';

  const templates = [
    { 
      id: 'postgres:16-alpine', 
      name: 'PostgreSQL 16 Server', 
      tag: 'Database Engine', 
      badge: 'SQL Database',
      defaultPortHost: '5432',
      defaultPortContainer: '5432',
      color: '#0284c7', 
      desc: 'High-performance SQL database engine running on standard port 5432.' 
    },
    { 
      id: 'dpage/pgadmin4:latest', 
      name: 'pgAdmin 4 Web GUI', 
      tag: 'PostgreSQL GUI', 
      badge: 'Database Admin',
      defaultPortHost: '5050',
      defaultPortContainer: '80',
      color: '#336791', 
      desc: 'Web-based administration & query tool for PostgreSQL.' 
    }
  ];

  const getAutoPort = (basePort) => {
    if (basePort === 5432) return '5432';
    const used = new Set();
    (existingServers || []).forEach(s => {
      const match = s.ports?.match(/(?:0\.0\.0\.0:)?(\d+)->/);
      if (match) used.add(parseInt(match[1], 10));
    });
    let port = basePort;
    while (used.has(port)) {
      port++;
    }
    return String(port);
  };

  const getAutoName = (basePrefix) => {
    const used = new Set((existingServers || []).map(s => s.name?.toLowerCase() || ''));
    if (!Array.from(used).some(n => n.includes(basePrefix))) {
      return basePrefix;
    }
    let count = 2;
    while (Array.from(used).some(n => n.includes(`${basePrefix}-${count}`))) {
      count++;
    }
    return `${basePrefix}-${count}`;
  };

  const [serverMode, setServerMode] = useState('prod'); // 'prod' (production server) or 'test' (sandbox)
  const [selectedTemplate, setSelectedTemplate] = useState('postgres:16-alpine');
  const [name, setName] = useState('postgres-prod');
  const [memory, setMemory] = useState('512m');
  const [cpus, setCpus] = useState('1.0');
  const [portHost, setPortHost] = useState('5432');
  const [portContainer, setPortContainer] = useState('5432');
  const [showAdvanced, setShowAdvanced] = useState(false);
  
  // Specific credentials for pgAdmin 4
  const [pgadminEmail, setPgadminEmail] = useState('admin@uptrix.internal');
  const [pgadminPassword, setPgadminPassword] = useState(() => generatePassword());

  // Specific credentials for PostgreSQL
  const [postgresUser, setPostgresUser] = useState('postgres');
  const [postgresPassword, setPostgresPassword] = useState(() => generatePassword());
  const [postgresDb, setPostgresDb] = useState('postgres');

  const [loading, setLoading] = useState(false);
  const [portCollisionNotice, setPortCollisionNotice] = useState(null);

  // Auto-set smart unique names & ports whenever template, serverMode or modal opens
  useEffect(() => {
    let active = true;
    const isPgAdminService = selectedTemplate.includes('pgadmin');
    
    if (isPgAdminService) {
      const baseName = 'pgadmin';
      setName(getAutoName(baseName));
      setPortContainer('80');

      fetch(`/api/test-servers/free-port?port=5050`)
        .then(r => r.json())
        .then(d => {
          if (!active) return;
          if (d && d.port) {
            setPortHost(String(d.port));
            if (d.wasBusy) {
              setPortCollisionNotice(`Port 5050 is in use. Auto-assigned pgAdmin Web GUI port ${d.port}.`);
            } else {
              setPortCollisionNotice(null);
            }
          } else {
            setPortHost(getAutoPort(5050));
          }
        })
        .catch(() => {
          if (active) setPortHost(getAutoPort(5050));
        });
    } else {
      // For PostgreSQL Server (Test Sandbox or Production Server), port MUST BE 5432 ONLY
      const basePrefix = serverMode === 'prod' ? 'postgres-prod' : 'postgres-test';
      setName(getAutoName(basePrefix));
      setPortHost('5432');
      setPortContainer('5432');
      setPortCollisionNotice(null);
    }

    return () => { active = false; };
  }, [selectedTemplate, serverMode, isOpen]);

  if (!isOpen) return null;

  const handleSelectTemplate = (tpl) => {
    setSelectedTemplate(tpl.id);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const isPgAdminService = selectedTemplate.includes('pgadmin');
      const finalPortHost = isPgAdminService ? (portHost ? parseInt(portHost, 10) : 5050) : 5432;
      const finalPortContainer = isPgAdminService ? (portContainer ? parseInt(portContainer, 10) : 80) : 5432;

      await onCreate({
        serverMode,
        image: selectedTemplate,
        name: name || (isPgAdminService ? 'pgadmin' : `postgres-${serverMode}`),
        memory,
        cpus,
        portHost: finalPortHost,
        portContainer: finalPortContainer,
        pgadminEmail,
        pgadminPassword,
        postgresUser: postgresUser || 'postgres',
        postgresPassword: postgresPassword || undefined,
        postgresDb: postgresDb || 'postgres'
      });
      onClose();
    } catch (err) {
      alert('Failed to launch server: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const isPgAdmin = selectedTemplate.includes('pgadmin');
  const isPostgres = selectedTemplate.includes('postgres');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn" onClick={onClose}>
      <div 
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-slate-800 dark:text-slate-100 animate-scaleUp max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <Boxes size={20} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Launch Server Container
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Deploy test sandboxes or production database services like pgAdmin
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-y-auto">
          <div className="p-6 space-y-5">
            {/* Target Tier: Production Server vs Test Sandbox */}
            <div>
              <label className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-2">
                Server Environment &amp; Target
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setServerMode('prod')}
                  className={`p-3 rounded-xl border text-left flex items-start gap-3 transition-all ${
                    serverMode === 'prod'
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className={`p-2 rounded-lg shrink-0 ${
                    serverMode === 'prod' ? 'bg-indigo-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}>
                    <Server size={18} />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">Production Server</span>
                      {serverMode === 'prod' && <Check size={14} className="text-indigo-600 dark:text-indigo-400" />}
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 leading-tight">
                      Permanent service with restart policy "always" for tools like pgAdmin &amp; DBs.
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setServerMode('test')}
                  className={`p-3 rounded-xl border text-left flex items-start gap-3 transition-all ${
                    serverMode === 'test'
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className={`p-2 rounded-lg shrink-0 ${
                    serverMode === 'test' ? 'bg-indigo-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}>
                    <Boxes size={18} />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">Test Sandbox</span>
                      {serverMode === 'test' && <Check size={14} className="text-indigo-600 dark:text-indigo-400" />}
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 leading-tight">
                      Isolated testing sandbox for testing scripts, commands, and temporary workloads.
                    </span>
                  </div>
                </button>
              </div>
            </div>

            {/* Template Selector Grid */}
            <div>
              <label className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-2">
                Select Service (pgAdmin 4 Web GUI or PostgreSQL 16 Server)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {templates.map((tpl) => {
                  const isSelected = selectedTemplate === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      onClick={() => handleSelectTemplate(tpl)}
                      className={`p-4 rounded-xl border cursor-pointer transition-all ${
                        isSelected 
                          ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 shadow-xs ring-1 ring-indigo-500/50' 
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex justify-between items-center mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className={`text-xs sm:text-sm font-bold ${
                            isSelected ? 'text-indigo-950 dark:text-white' : 'text-slate-900 dark:text-slate-100'
                          }`}>
                            {tpl.name}
                          </span>
                          {tpl.badge && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-300 dark:border-sky-800">
                              {tpl.badge}
                            </span>
                          )}
                        </div>
                        {isSelected && <Check size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />}
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block leading-relaxed">
                        {tpl.desc}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Port Collision Auto-Resolution Alert */}
            {portCollisionNotice && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                <span className="font-bold shrink-0">Port Notice:</span>
                <span>{portCollisionNotice}</span>
              </div>
            )}

            {/* Specific Credentials Panel for pgAdmin 4 */}
            {isPgAdmin && (
              <div className="p-4 rounded-xl bg-blue-50/80 dark:bg-slate-950/80 border border-blue-200 dark:border-blue-900/60 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-900 dark:text-blue-300">
                  <Database size={16} className="text-blue-600 dark:text-blue-400" />
                  <span>pgAdmin 4 Login Credentials &amp; Access</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-normal">
                  Configure the administrator credentials you will use to log into the pgAdmin Web GUI once launched:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                      pgAdmin Email / Username
                    </label>
                    <div className="relative">
                      <Mail size={14} className="absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="email"
                        value={pgadminEmail}
                        onChange={(e) => setPgadminEmail(e.target.value)}
                        required
                        placeholder="admin@uptrix.internal"
                        className="w-full pl-9 pr-3 py-1.5 rounded-xl text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                      pgAdmin Password
                    </label>
                    <div className="relative">
                      <Lock size={14} className="absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        value={pgadminPassword}
                        onChange={(e) => setPgadminPassword(e.target.value)}
                        required
                        placeholder="auto-generated"
                        className="w-full pl-9 pr-3 py-1.5 rounded-xl text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                      />
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-blue-700 dark:text-blue-300 bg-blue-100/60 dark:bg-blue-950/40 p-2.5 rounded-lg flex items-center justify-between">
                  <span>Web URL: <strong>http://&lt;VPS-IP&gt;:{portHost || '5050'}</strong></span>
                  <span className="font-semibold">Direct Web Browser Access</span>
                </div>
              </div>
            )}

            {/* Specific Credentials Panel for PostgreSQL 16 */}
            {isPostgres && (
              <div className="p-4 rounded-xl bg-sky-50/80 dark:bg-slate-950/80 border border-sky-200 dark:border-sky-900/60 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-sky-900 dark:text-sky-300">
                    <Database size={16} className="text-sky-600 dark:text-sky-400" />
                    <span>PostgreSQL Database Credentials (.env Configuration)</span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                    Host Port: 5432 (Standard PostgreSQL Port)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                      Postgres User (DB_USER)
                    </label>
                    <input
                      type="text"
                      value={postgresUser}
                      onChange={(e) => setPostgresUser(e.target.value)}
                      required
                      className="w-full px-3 py-1.5 rounded-xl text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                      Password (DB_PASSWORD)
                    </label>
                    <input
                      type="text"
                      value={postgresPassword}
                      onChange={(e) => setPostgresPassword(e.target.value)}
                      required
                      className="w-full px-3 py-1.5 rounded-xl text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                      DB Name (DB_NAME)
                    </label>
                    <input
                      type="text"
                      value={postgresDb}
                      onChange={(e) => setPostgresDb(e.target.value)}
                      required
                      className="w-full px-3 py-1.5 rounded-xl text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                    />
                  </div>
                </div>

                {/* Live .env preview */}
                <div className="mt-2 rounded-xl bg-slate-950 border border-slate-800 p-3 text-[11px] font-mono text-emerald-400">
                  <div className="text-[10px] text-slate-400 font-sans font-bold uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Live .env Preview (Generated upon creation)</span>
                    <span className="text-emerald-500">Auto-formatted (Port 5432)</span>
                  </div>
                  <div className="leading-tight space-y-0.5">
                    <div>DB_HOST={host}</div>
                    <div>DB_NAME={postgresDb || 'postgres'}</div>
                    <div>DB_PASSWORD={postgresPassword || '<generated on create>'}</div>
                    <div>DB_PORT=5432</div>
                    <div>DB_USER={postgresUser || 'postgres'}</div>
                    <div className="text-slate-400">DATABASE_URL=postgresql://{postgresUser || 'postgres'}:{postgresPassword || '<generated on create>'}@{host}:5432/{postgresDb || 'postgres'}</div>
                  </div>
                </div>
              </div>
            )}

            {/* Advanced Container Settings (Auto-Configured by Default) */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between text-left text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <Settings size={15} className="text-slate-400" />
                  <span>Container Name, RAM, CPU &amp; Port Settings</span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    Auto-Configured (No change needed)
                  </span>
                </div>
                <div className="flex items-center gap-2 text-slate-400 text-[11px] font-normal shrink-0">
                  <span className="hidden sm:inline font-mono">{name || 'auto'} • {memory} • Port {portHost}</span>
                  <ChevronDown size={14} className={`transition-transform duration-200 ${showAdvanced ? 'rotate-180' : ''}`} />
                </div>
              </button>

              {showAdvanced && (
                <div className="p-4 bg-white dark:bg-slate-900 space-y-4 border-t border-slate-200 dark:border-slate-800">
                  {/* Server Name */}
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                      Container Name (Auto-assigned unique name)
                    </label>
                    <input
                      type="text"
                      placeholder={isPgAdmin ? 'pgadmin' : 'postgres-db'}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-xs font-mono"
                    />
                  </div>

                  {/* Resource Limits: RAM & CPU */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                        RAM Allocation
                      </label>
                      <select 
                        value={memory} 
                        onChange={(e) => setMemory(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-xs"
                      >
                        <option value="256m">256 MB (Ultra-Light)</option>
                        <option value="512m">512 MB (Standard Recommended)</option>
                        <option value="1g">1 GB (Heavy workloads)</option>
                        <option value="2g">2 GB (Maximum)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                        CPU Limit
                      </label>
                      <select 
                        value={cpus} 
                        onChange={(e) => setCpus(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-xs"
                      >
                        <option value="0.5">0.5 vCPU Core</option>
                        <option value="1.0">1.0 vCPU Core (Standard)</option>
                        <option value="2.0">2.0 vCPU Cores</option>
                      </select>
                    </div>
                  </div>

                  {/* Port Forwarding */}
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                      Port Forwarding (Host Port &rarr; Container Port)
                    </label>
                    <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-center">
                      <input
                        type="number"
                        placeholder="5432"
                        value={isPgAdmin ? portHost : '5432'}
                        readOnly={!isPgAdmin}
                        onChange={(e) => isPgAdmin && setPortHost(e.target.value)}
                        className={`w-full px-3 py-2 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-mono shadow-xs ${!isPgAdmin ? 'bg-slate-100 dark:bg-slate-900/80 cursor-not-allowed text-emerald-600 dark:text-emerald-400 font-bold' : 'focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500'}`}
                      />
                      <span className="text-slate-400 text-xs font-bold px-1">&rarr;</span>
                      <input
                        type="number"
                        placeholder={isPgAdmin ? '80' : '5432'}
                        value={isPgAdmin ? portContainer : '5432'}
                        readOnly={!isPgAdmin}
                        onChange={(e) => isPgAdmin && setPortContainer(e.target.value)}
                        className={`w-full px-3 py-2 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-mono shadow-xs ${!isPgAdmin ? 'bg-slate-100 dark:bg-slate-900/80 cursor-not-allowed text-emerald-600 dark:text-emerald-400 font-bold' : 'focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500'}`}
                      />
                    </div>
                    <span className="text-[11px] text-slate-400 mt-1 block">
                      {isPgAdmin 
                        ? 'Access pgAdmin in your browser at http://' + host + ':' + (portHost || 5050)
                        : 'PostgreSQL database server runs on standard port 5432 only.'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex justify-end gap-2.5">
            <button 
              type="button" 
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors shadow-xs"
            >
              Cancel
            </button>
            <button 
              type="submit" 
              disabled={loading}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white transition-all shadow-sm ${
                serverMode === 'prod' 
                  ? 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-500/20' 
                  : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20'
              } disabled:opacity-50`}
            >
              {loading ? 'Spinning Up Container...' : (isPgAdmin ? 'Launch pgAdmin 4 Server' : 'Launch Server')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
