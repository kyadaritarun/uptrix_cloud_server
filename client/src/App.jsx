import React, { useState, useEffect, useRef } from 'react';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import MetricsCards from './components/MetricsCards';
import TestServersView from './components/TestServersView';
import DeploymentsView from './components/DeploymentsView';
import TerminalView from './components/TerminalView';
import ProcessesView from './components/ProcessesView';
import FileManagerView from './components/FileManagerView';
import NotesView from './components/NotesView';
import ConnectModal from './components/ConnectModal';
import CreateTestServerModal from './components/CreateTestServerModal';
import ConnectionCredentialsModal from './components/ConnectionCredentialsModal';
import DeployModal from './components/DeployModal';
import LogsModal from './components/LogsModal';
import { wsUrl } from './auth';
import { 
  RotateCw, 
  Trash2, 
  Terminal as TerminalIcon, 
  ShieldCheck, 
  Server, 
  Zap, 
  Rocket,
  Plus
} from 'lucide-react';

export default function App({ onLogout }) {
  const [currentTab, setTab] = useState('overview'); // overview, test-servers, deployments, terminal, processes, files, notes
  const [vpsStatus, setVpsStatus] = useState({
    connected: false,
    mode: 'demo',
    host: 'demo.uptrix.internal',
    username: 'root',
    port: 22,
    osInfo: {
      hostname: 'uptrix-vps-primary',
      distro: 'Ubuntu 24.04 LTS',
      kernel: 'Linux 6.8.0 x86_64',
      uptime: '14 days',
      cpuCores: 4
    }
  });

  const [metrics, setMetrics] = useState(null);
  const [testServers, setTestServers] = useState([]);
  const [deployments, setDeployments] = useState([]);
  const [processes, setProcesses] = useState([]);
  const [services, setServices] = useState([]);
  
  // Modals
  const [isConnectOpen, setConnectOpen] = useState(false);
  const [isCreateServerOpen, setCreateServerOpen] = useState(false);
  const [selectedCredentialsServer, setSelectedCredentialsServer] = useState(null);
  const [isDeployOpen, setDeployOpen] = useState(false);
  const [selectedLogsApp, setSelectedLogsApp] = useState(null);
  const [terminalInitialCmd, setTerminalInitialCmd] = useState('');
  const [notification, setNotification] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('uptrix_theme') || 'light');

  // Synchronize Tailwind 'dark' class on <html>
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const showNotification = (msg) => {
    setNotification(msg);
    setTimeout(() => setNotification(''), 3500);
  };

  const toggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
    localStorage.setItem('uptrix_theme', nextTheme);
    showNotification(nextTheme === 'light' ? 'Switched to White Theme' : 'Switched to Dark Mode');
  };

  const handleRunNoteInTerminal = (cmd) => {
    const firstLine = cmd.split('\n')[0].split('#')[0].trim();
    setTerminalInitialCmd(firstLine || cmd);
    setTab('terminal');
    showNotification(`Transferred command to Web Terminal: ${firstLine || cmd}`);
  };

  // 1. Initial Data Fetching
  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/status');
      const data = await res.json();
      setVpsStatus(data);
    } catch (e) {
      console.error('Error fetching status:', e);
    }
  };

  const fetchTestServers = async () => {
    try {
      const res = await fetch('/api/test-servers');
      const data = await res.json();
      setTestServers(data);
    } catch (e) {
      console.error('Error fetching test servers:', e);
    }
  };

  const fetchDeployments = async () => {
    try {
      const res = await fetch('/api/deployments');
      const data = await res.json();
      setDeployments(data);
    } catch (e) {
      console.error('Error fetching deployments:', e);
    }
  };

  const fetchProcessesAndServices = async () => {
    try {
      const [pRes, sRes] = await Promise.all([
        fetch('/api/processes'),
        fetch('/api/services')
      ]);
      const pData = await pRes.json();
      const sData = await sRes.json();
      setProcesses(pData);
      setServices(sData);
    } catch (e) {
      console.error('Error fetching processes:', e);
    }
  };

  // While any deployment is running, refresh every 1.5s so build logs stream into the Logs window.
  useEffect(() => {
    if (!deployments.some((d) => d.status === 'deploying')) return undefined;
    const timer = setInterval(fetchDeployments, 1500);
    return () => clearInterval(timer);
  }, [deployments]);

  useEffect(() => {
    fetchStatus();
    fetchTestServers();
    fetchDeployments();
    fetchProcessesAndServices();
  }, []);

  // 2. Real-time Telemetry WebSocket
  useEffect(() => {
    let ws;
    let timer;

    const connectWS = () => {
      ws = new WebSocket(wsUrl('metrics'));

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          setMetrics(data);
        } catch (e) {
          console.error('Telemetry parse error:', e);
        }
      };

      ws.onclose = () => {
        timer = setTimeout(connectWS, 2500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connectWS();

    return () => {
      if (ws) ws.close();
      if (timer) clearTimeout(timer);
    };
  }, []);

  // 3. Connect/Disconnect SSH Handlers
  const handleConnect = async (credentials) => {
    const res = await fetch('/api/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials)
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Connection failed');
    }
    await fetchStatus();
    await fetchProcessesAndServices();
    showNotification(credentials.isDemo ? 'Switched to Demo VPS environment' : 'Successfully connected to VPS host!');
  };

  // 4. Test Server Handlers
  const handleCreateTestServer = async (serverData) => {
    const res = await fetch('/api/test-servers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(serverData)
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'Failed to create server');
    }
    await fetchTestServers();
    showNotification(`Server "${serverData.name}" launched successfully!`);
    if (data.server) {
      setSelectedCredentialsServer(data.server);
    }
    return data.server;
  };

  const handleTestServerAction = async (id, action) => {
    const res = await fetch(`/api/test-servers/${id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    await fetchTestServers();
    showNotification(`Action "${action}" completed on container.`);
  };

  const handleOpenTerminalForServer = (server) => {
    if (server.isPostgresNative || server.image?.includes('postgres') || server.name?.includes('postgres')) {
      const db = server.dbConfig?.DB_NAME || 'postgres';
      setTerminalInitialCmd(`sudo -u postgres psql -d ${db}`);
    } else {
      setTerminalInitialCmd(`docker exec -it ${server.name} /bin/sh || docker exec -it ${server.name} /bin/bash`);
    }
    setTab('terminal');
  };

  // 5. Deployment Actions
  const handleDeployApp = async (deployData) => {
    const res = await fetch('/api/deployments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(deployData)
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'Deployment initiation failed');
    }
    await fetchDeployments();
    showNotification(`Deployment started for ${deployData.name}!`);
    setSelectedLogsApp(data.deployment);
  };

  const handleDeploymentAction = async (id, action) => {
    if (action === 'redeploy') {
      const current = deployments.find(d => d.id === id);
      if (current) setSelectedLogsApp(current);
    }
    const res = await fetch(`/api/deployments/${id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    const data = await res.json();
    if (action === 'redeploy' && data.deployment) {
      setSelectedLogsApp(data.deployment);
    }
    await fetchDeployments();
    showNotification(`Deployment ${action} command executed.`);
  };

  // 6. Process & Service Actions
  const handleKillProcess = async (pid) => {
    await fetch('/api/processes/kill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid })
    });
    await fetchProcessesAndServices();
    showNotification(`Process ${pid} terminated.`);
  };

  const handleServiceAction = async (name, action) => {
    await fetch(`/api/services/${name}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    await fetchProcessesAndServices();
    showNotification(`Service ${name} ${action} performed.`);
  };

  // Quick Action execution
  const runQuickAction = async (actionName, cmd) => {
    showNotification(`Running "${actionName}"...`);
    try {
      const res = await fetch('/api/exec', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: cmd })
      });
      const data = await res.json();
      showNotification(`"${actionName}" finished!`);
    } catch (e) {
      showNotification(`Failed to execute: ${e.message}`);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-100/60 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-sans selection:bg-indigo-500 selection:text-white transition-colors duration-200">
      {/* Toast Notification Banner */}
      {notification && (
        <div className="fixed top-5 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl text-xs sm:text-sm font-semibold text-slate-900 dark:text-white animate-fadeIn">
          <Zap size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span>{notification}</span>
        </div>
      )}

      {/* Left Navigation Sidebar */}
      <Sidebar 
        currentTab={currentTab} 
        setTab={setTab} 
        vpsStatus={vpsStatus} 
        onOpenConnect={() => setConnectOpen(true)} 
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen bg-slate-50/70 dark:bg-slate-950 transition-colors duration-200">
        <Navbar 
          vpsStatus={vpsStatus} 
          metrics={metrics}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenConnect={() => setConnectOpen(true)}
          onOpenCreateServer={() => setCreateServerOpen(true)}
          onOpenDeploy={() => setDeployOpen(true)}
          onLogout={onLogout}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {/* TAB 1: OVERVIEW & REAL-TIME LOAD */}
          {currentTab === 'overview' && (
            <div className="flex flex-col gap-6">
              <MetricsCards metrics={metrics} osInfo={vpsStatus.osInfo} />

              {/* Quick Actions Panel */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col gap-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                      <Zap size={16} />
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">One-Click Server Operations</h3>
                  </div>
                  <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">
                    Execute instant maintenance routines without terminal commands
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div 
                    onClick={() => runQuickAction('Health Check', 'df -h && free -m && uptime')}
                    className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800/80 hover:border-emerald-500/40 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20 transition-all cursor-pointer flex items-center gap-3.5 group"
                    role="button"
                    tabIndex={0}
                  >
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 group-hover:scale-105 transition-transform">
                      <ShieldCheck size={20} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">Run Health Audit</span>
                        <span className="text-slate-400 group-hover:text-emerald-500 transition-colors text-xs font-bold">→</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">Audit disk, free RAM & load</div>
                    </div>
                  </div>

                  <div 
                    onClick={() => runQuickAction('Clean Docker System', 'docker system prune -f')}
                    className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800/80 hover:border-cyan-500/40 hover:bg-cyan-50/30 dark:hover:bg-cyan-950/20 transition-all cursor-pointer flex items-center gap-3.5 group"
                    role="button"
                    tabIndex={0}
                  >
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-600 dark:text-cyan-400 shrink-0 group-hover:scale-105 transition-transform">
                      <Trash2 size={20} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">Prune Docker Cache</span>
                        <span className="text-slate-400 group-hover:text-cyan-500 transition-colors text-xs font-bold">→</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">Reclaim SSD space from layers</div>
                    </div>
                  </div>

                  <div 
                    onClick={() => runQuickAction('Reload Nginx', 'nginx -t && systemctl reload nginx')}
                    className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800/80 hover:border-amber-500/40 hover:bg-amber-50/30 dark:hover:bg-amber-950/20 transition-all cursor-pointer flex items-center gap-3.5 group"
                    role="button"
                    tabIndex={0}
                  >
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 group-hover:scale-105 transition-transform">
                      <RotateCw size={20} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">Test & Reload Nginx</span>
                        <span className="text-slate-400 group-hover:text-amber-500 transition-colors text-xs font-bold">→</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">Validate & reload zero-downtime</div>
                    </div>
                  </div>

                  <div 
                    onClick={() => {
                      setTerminalInitialCmd('top');
                      setTab('terminal');
                    }}
                    className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800/80 hover:border-indigo-500/40 hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20 transition-all cursor-pointer flex items-center gap-3.5 group"
                    role="button"
                    tabIndex={0}
                  >
                    <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0 group-hover:scale-105 transition-transform">
                      <TerminalIcon size={20} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">Launch Live HTOP</span>
                        <span className="text-slate-400 group-hover:text-indigo-500 transition-colors text-xs font-bold">→</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">Interactive process viewer in SSH</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Jump Previews: Test Servers & Deployments */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Test Server Snapshot */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                        <Server size={16} />
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">Test Server Sandboxes</h4>
                    </div>
                    <button 
                      onClick={() => setTab('test-servers')} 
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                    >
                      View All ({testServers.length})
                    </button>
                  </div>

                  {testServers.length === 0 ? (
                    <div className="py-8 text-center flex flex-col items-center">
                      <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
                        <Server size={20} />
                      </div>
                      <h5 className="text-sm font-bold text-slate-900 dark:text-white">No Active Database Services</h5>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mt-1 mb-4">
                        Spin up PostgreSQL 16 databases and pgAdmin 4 Web GUIs with instant .env connection credentials.
                      </p>
                      <button 
                        onClick={() => setCreateServerOpen(true)} 
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
                      >
                        <Plus size={14} /> Spin Up Test Server
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {testServers.slice(0, 3).map((s) => (
                        <div key={s.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                          <div>
                            <div className="font-bold text-xs text-slate-900 dark:text-white">{s.name}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{s.image} • {s.ports}</div>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            s.state === 'running' || s.status.includes('Up') 
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' 
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                          }`}>
                            {s.state === 'running' || s.status.includes('Up') ? 'Running' : 'Stopped'}
                          </span>
                        </div>
                      ))}
                      <button 
                        onClick={() => setCreateServerOpen(true)} 
                        className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/80 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 transition-colors mt-1"
                      >
                        <Plus size={14} /> Create Another Test Server
                      </button>
                    </div>
                  )}
                </div>

                {/* Deployed Apps Snapshot */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
                        <Zap size={16} />
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">Active Deployments</h4>
                    </div>
                    <button 
                      onClick={() => setTab('deployments')} 
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                    >
                      View All ({deployments.length})
                    </button>
                  </div>

                  {deployments.length === 0 ? (
                    <div className="py-8 text-center flex flex-col items-center">
                      <div className="w-12 h-12 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800 flex items-center justify-center text-cyan-600 dark:text-cyan-400 mb-3">
                        <Rocket size={20} />
                      </div>
                      <h5 className="text-sm font-bold text-slate-900 dark:text-white">No Apps Deployed</h5>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mt-1 mb-4">
                        Connect GitHub repositories or local directories with automated build scripts & zero-downtime PM2.
                      </p>
                      <button 
                        onClick={() => setDeployOpen(true)} 
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
                      >
                        <Plus size={14} /> Deploy New Application
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {deployments.slice(0, 3).map((d) => (
                        <div key={d.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                          <div>
                            <div className="font-bold text-xs text-slate-900 dark:text-white">{d.name}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Port {d.port} • {d.type}</div>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            d.status === 'healthy' 
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' 
                              : 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                          }`}>
                            {d.status}
                          </span>
                        </div>
                      ))}
                      <button 
                        onClick={() => setDeployOpen(true)} 
                        className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-cyan-600 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-800/80 hover:bg-cyan-50/50 dark:hover:bg-cyan-950/30 transition-colors mt-1"
                      >
                        <Plus size={14} /> Deploy New Application
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TEST SERVERS (SANDBOXES) */}
          {currentTab === 'test-servers' && (
            <TestServersView 
              servers={testServers} 
              vpsStatus={vpsStatus}
              onOpenCreate={() => setCreateServerOpen(true)} 
              onAction={handleTestServerAction}
              onOpenTerminalForServer={handleOpenTerminalForServer}
              onViewCredentials={(server) => setSelectedCredentialsServer(server)}
            />
          )}

          {/* TAB 3: DEPLOYMENTS (MINI PAAS) */}
          {currentTab === 'deployments' && (
            <DeploymentsView 
              deployments={deployments}
              onOpenDeploy={() => setDeployOpen(true)}
              onAction={handleDeploymentAction}
              onOpenLogs={(app) => setSelectedLogsApp(app)}
            />
          )}

          {/* TAB 4: WEB TERMINAL */}
          {currentTab === 'terminal' && (
            <TerminalView 
              vpsStatus={vpsStatus} 
              initialCommand={terminalInitialCmd} 
            />
          )}

          {/* TAB 5: PROCESSES & SERVICES */}
          {currentTab === 'processes' && (
            <ProcessesView 
              processes={processes} 
              services={services}
              onKillProcess={handleKillProcess}
              onServiceAction={handleServiceAction}
              onRefresh={fetchProcessesAndServices}
            />
          )}

          {/* TAB 6: FILE MANAGER & CODE EDITOR */}
          {currentTab === 'files' && (
            <FileManagerView />
          )}

          {/* TAB 7: NOTES & SAVED COMMENTS */}
          {currentTab === 'notes' && (
            <NotesView onRunInTerminal={handleRunNoteInTerminal} />
          )}
        </main>
      </div>

      {/* Modals */}
      <ConnectModal 
        isOpen={isConnectOpen} 
        onClose={() => setConnectOpen(false)} 
        onConnect={handleConnect}
        vpsStatus={vpsStatus}
      />

      <CreateTestServerModal 
        isOpen={isCreateServerOpen} 
        onClose={() => setCreateServerOpen(false)} 
        onCreate={handleCreateTestServer}
        vpsHost={vpsStatus?.host}
        existingServers={testServers}
      />

      <ConnectionCredentialsModal 
        isOpen={!!selectedCredentialsServer} 
        onClose={() => setSelectedCredentialsServer(null)} 
        server={selectedCredentialsServer} 
        vpsHost={vpsStatus?.host}
      />

      <DeployModal 
        isOpen={isDeployOpen} 
        onClose={() => setDeployOpen(false)} 
        onDeploy={handleDeployApp}
      />

      <LogsModal 
        isOpen={!!selectedLogsApp} 
        onClose={() => setSelectedLogsApp(null)} 
        app={(selectedLogsApp && deployments.find((d) => d.id === selectedLogsApp.id)) || selectedLogsApp} 
      />
    </div>
  );
}
