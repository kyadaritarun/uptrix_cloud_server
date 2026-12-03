import React, { useState, useEffect, useRef, useMemo } from 'react';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import MetricsCards from './components/MetricsCards';
import DaemonHealthRadar from './components/DaemonHealthRadar';
import TopProcessesCard from './components/TopProcessesCard';
import OverviewBottomGrid from './components/OverviewBottomGrid';
import TestServersView from './components/TestServersView';
import DeploymentsView from './components/DeploymentsView';
import ApplicationLogsView from './components/ApplicationLogsView';
import TerminalView from './components/TerminalView';
import ProcessesView from './components/ProcessesView';
import FirewallSecurityView from './components/FirewallSecurityView';
import SslCertificatesView from './components/SslCertificatesView';
import FileManagerView from './components/FileManagerView';
import NotesView from './components/NotesView';
import ConnectModal from './components/ConnectModal';
import CreateTestServerModal from './components/CreateTestServerModal';
import ConnectionCredentialsModal from './components/ConnectionCredentialsModal';
import DeployModal from './components/DeployModal';
import LogsModal from './components/LogsModal';
import TwoFactorModal from './components/TwoFactorModal';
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

const TAB_ROUTES = {
  overview: '/overview',
  deployments: '/deployments',
  applogs: '/logs',
  terminal: '/terminal',
  processes: '/processes',
  security: '/firewall',
  ssl: '/ssl',
  files: '/files',
  notes: '/notes',
  'test-servers': '/sandboxes'
};

const ROUTE_TO_TAB = {
  '/': 'overview',
  '/overview': 'overview',
  '/deployments': 'deployments',
  '/logs': 'applogs',
  '/applogs': 'applogs',
  '/terminal': 'terminal',
  '/processes': 'processes',
  '/firewall': 'security',
  '/security': 'security',
  '/ssl': 'ssl',
  '/files': 'files',
  '/notes': 'notes',
  '/sandboxes': 'test-servers',
  '/test-servers': 'test-servers'
};

function getTabFromUrl() {
  if (typeof window === 'undefined') return 'overview';
  const cleanPath = (window.location.pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
  return ROUTE_TO_TAB[cleanPath] || 'overview';
}

export default function App({ onLogout }) {
  const [currentTab, setCurrentTab] = useState(() => getTabFromUrl());

  const setTab = (nextTab) => {
    const validTab = TAB_ROUTES[nextTab] ? nextTab : 'overview';
    setCurrentTab(validTab);
    const targetPath = TAB_ROUTES[validTab];
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState({ tab: validTab }, '', targetPath);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const initialTab = getTabFromUrl();
    const canonicalPath = TAB_ROUTES[initialTab];
    if (window.location.pathname !== canonicalPath) {
      window.history.replaceState({ tab: initialTab }, '', canonicalPath);
    }
    const onPopState = () => {
      setCurrentTab(getTabFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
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
  const [hiddenAppIds, setHiddenAppIds] = useState([]);
  const [deployFocusTrigger, setDeployFocusTrigger] = useState(0);
  const [processes, setProcesses] = useState([]);
  const [services, setServices] = useState([]);
  const [firewallSummary, setFirewallSummary] = useState(null);
  const [sslSummary, setSslSummary] = useState(null);
  const [streamPaused, setStreamPaused] = useState(false);
  const streamPausedRef = useRef(false);
  streamPausedRef.current = streamPaused;
  
  // Modals
  const [isConnectOpen, setConnectOpen] = useState(false);
  const [isCreateServerOpen, setCreateServerOpen] = useState(false);
  const [selectedCredentialsServer, setSelectedCredentialsServer] = useState(null);
  const [isDeployOpen, setDeployOpen] = useState(false);
  const [selectedLogsApp, setSelectedLogsApp] = useState(null);
  const [isTwoFactorOpen, setTwoFactorOpen] = useState(false);
  const [terminalInitialCmd, setTerminalInitialCmd] = useState('');
  const [notification, setNotification] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('uptrix_theme') || 'light');
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    const saved = localStorage.getItem('novaclouds_sidebar_open');
    if (saved !== null) return saved !== 'false';
    return typeof window !== 'undefined' ? window.innerWidth >= 768 : true;
  });

  const toggleSidebar = () => {
    setIsSidebarOpen((prev) => {
      const next = !prev;
      localStorage.setItem('novaclouds_sidebar_open', String(next));
      return next;
    });
  };

  const closeSidebar = () => {
    setIsSidebarOpen(false);
    localStorage.setItem('novaclouds_sidebar_open', 'false');
  };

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

  const fetchMetrics = async () => {
    try {
      const res = await fetch('/api/metrics');
      if (res.ok) {
        const data = await res.json();
        const telemetry = data?.type === 'metrics' && data.payload ? data.payload : (data?.payload || data);
        setMetrics(telemetry);
      }
    } catch (e) {
      console.error('Error fetching metrics:', e);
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
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) setDeployments(data);
    } catch (e) {
      console.error('Error fetching deployments:', e);
    }
  };

  const fetchHiddenApps = async () => {
    try {
      const res = await fetch('/api/deployments/hidden');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.hiddenIds)) {
        setHiddenAppIds(data.hiddenIds);
      }
    } catch (e) {
      console.error('Error fetching hidden deployments:', e);
    }
  };

  const persistHiddenApps = async (nextIds) => {
    try {
      await fetch('/api/deployments/hidden', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hiddenIds: nextIds })
      });
      await fetchSecuritySummary();
    } catch (e) {
      console.error('Error saving hidden deployments:', e);
    }
  };

  const handleHideApp = (appId) => {
    setHiddenAppIds((prev) => {
      if (prev.includes(appId)) return prev;
      const next = [...prev, appId];
      persistHiddenApps(next);
      return next;
    });
  };

  const handleShowAllHiddenApps = () => {
    setHiddenAppIds([]);
    persistHiddenApps([]);
  };

  const visibleDeployments = useMemo(
    () => (deployments || []).filter((d) => !hiddenAppIds.includes(d.id)),
    [deployments, hiddenAppIds]
  );

  const fetchProcessesAndServices = async () => {
    try {
      const [pRes, sRes] = await Promise.all([
        fetch('/api/processes'),
        fetch('/api/services')
      ]);
      if (pRes.ok) {
        const pData = await pRes.json();
        if (Array.isArray(pData)) setProcesses(pData);
      }
      if (sRes.ok) {
        const sData = await sRes.json();
        if (Array.isArray(sData)) setServices(sData);
      }
    } catch (e) {
      console.error('Error fetching processes:', e);
    }
  };

  const hasDeployingApp = useMemo(
    () => deployments.some((d) => d.status === 'deploying'),
    [deployments]
  );

  // While any deployment is running, refresh every 1.5s so build logs stream into the Logs window.
  useEffect(() => {
    if (!hasDeployingApp) return undefined;
    const timer = setInterval(fetchDeployments, 1500);
    return () => clearInterval(timer);
  }, [hasDeployingApp]);

  const fetchSecuritySummary = async () => {
    try {
      const [fwRes, sslRes] = await Promise.all([
        fetch('/api/firewall'),
        fetch('/api/ssl')
      ]);
      if (fwRes.ok) setFirewallSummary(await fwRes.json());
      if (sslRes.ok) setSslSummary(await sslRes.json());
    } catch (e) {
      console.error('Error fetching overview security summary:', e);
    }
  };

  useEffect(() => {
    fetchStatus();
    fetchMetrics();
    fetchTestServers();
    fetchDeployments();
    fetchHiddenApps();
    fetchProcessesAndServices();
    fetchSecuritySummary();
  }, []);

  useEffect(() => {
    if (currentTab === 'overview') {
      fetchSecuritySummary();
      fetchProcessesAndServices();
    } else if (currentTab === 'processes') {
      fetchProcessesAndServices();
    }
  }, [currentTab, vpsStatus?.connected, vpsStatus?.mode]);

  // 2. Real-time Telemetry WebSocket
  useEffect(() => {
    let ws;
    let timer;

    const connectWS = () => {
      ws = new WebSocket(wsUrl('metrics'));

      ws.onmessage = (event) => {
        if (streamPausedRef.current) return;
        try {
          const data = JSON.parse(event.data);
          const telemetry = data?.type === 'metrics' && data.payload ? data.payload : (data?.payload || data);
          setMetrics(telemetry);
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
    await fetchMetrics();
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
    if (data.deployment) {
      setDeployments((prev) => [
        data.deployment,
        ...prev.filter((d) => d.id !== data.deployment.id && d.name !== data.deployment.name)
      ]);
      setHiddenAppIds((prev) => {
        const next = prev.filter((hid) => hid !== data.deployment.id && hid !== data.deployment.name);
        if (next.length !== prev.length) persistHiddenApps(next);
        return next;
      });
      setDeployFocusTrigger((n) => n + 1);
    }
    await fetchDeployments();
    showNotification(`Deployment started for ${deployData.name}!`);
    setSelectedLogsApp(data.deployment);
  };

  const handleDeploymentAction = async (id, action) => {
    if (action === 'redeploy') {
      const current = deployments.find(d => d.id === id);
      if (current) setSelectedLogsApp(current);
    } else if (action === 'stop') {
      setDeployments(prev => prev.map(d => d.id === id ? { ...d, status: 'stopped' } : d));
    } else if (action === 'restart') {
      setDeployments(prev => prev.map(d => d.id === id ? { ...d, status: 'deploying' } : d));
    }

    try {
      const res = await fetch(`/api/deployments/${id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });
      const data = await res.json();
      if (!res.ok || data.error || data.success === false) {
        throw new Error(data.error || data.message || `Failed to execute ${action}`);
      }
      if (data.deployment) {
        setDeployments(prev => prev.map(d => d.id === id ? { ...d, ...data.deployment } : d));
        if (action === 'redeploy') {
          setSelectedLogsApp(data.deployment);
        }
      }
      await fetchDeployments();
      showNotification(`Deployment ${action} command executed successfully.`);
    } catch (err) {
      await fetchDeployments();
      showNotification(err.message || `Failed to ${action} deployment.`);
    }
  };

  // 6. Process & Service Actions
  const handleKillProcess = async (pid) => {
    const res = await fetch('/api/processes/kill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      const msg = data.message || `Failed to terminate process ${pid}`;
      showNotification(msg);
      throw new Error(msg);
    }
    await fetchProcessesAndServices();
    showNotification(data.message || `Process ${pid} terminated.`);
  };

  const handleServiceAction = async (name, action) => {
    const res = await fetch(`/api/services/${encodeURIComponent(name)}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      const msg = data.message || `Failed to ${action} service ${name}`;
      showNotification(msg);
      throw new Error(msg);
    }
    await fetchProcessesAndServices();
    showNotification(data.message || `Service ${name} ${action} performed.`);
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
        isOpen={isSidebarOpen}
        onClose={closeSidebar}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen bg-slate-50/70 dark:bg-slate-950 transition-colors duration-200">
        <Navbar 
          vpsStatus={vpsStatus} 
          metrics={metrics}
          theme={theme}
          onToggleTheme={toggleTheme}
          isSidebarOpen={isSidebarOpen}
          onToggleSidebar={toggleSidebar}
          onOpen2FA={() => setTwoFactorOpen(true)}
          onOpenConnect={() => setConnectOpen(true)}
          onLogout={onLogout}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {/* TAB 1: OVERVIEW & REAL-TIME LOAD */}
          {currentTab === 'overview' && (
            <div className="flex flex-col gap-6">
              <MetricsCards
                metrics={metrics}
                vpsStatus={vpsStatus}
                deployments={visibleDeployments}
                firewallSummary={firewallSummary}
                sslSummary={sslSummary}
                streamPaused={streamPaused}
                onToggleStream={() => setStreamPaused(p => !p)}
                onNavigateTab={setTab}
                onOpenDeploy={() => setDeployOpen(true)}
                onQuickAction={runQuickAction}
                onDeployAction={handleDeploymentAction}
              />

              <OverviewBottomGrid
                deployments={visibleDeployments}
                sslSummary={sslSummary}
                firewallSummary={firewallSummary}
                daemons={metrics?.daemons || metrics?.payload?.daemons}
                sessions={metrics?.sessions || metrics?.payload?.sessions}
                onNavigateTab={setTab}
                onOpenDeploy={() => setDeployOpen(true)}
                onDeployAction={handleDeploymentAction}
                onOpenLogs={(app) => setSelectedLogsApp(app)}
              />

              {/* Daemon Radar + Top Processes Side by Side */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                <div className="xl:col-span-5 flex flex-col">
                  <DaemonHealthRadar 
                    daemons={metrics?.daemons || (metrics?.payload?.daemons)}
                    onQuickAction={runQuickAction}
                    onNavigateTab={setTab}
                  />
                </div>

                <div className="xl:col-span-7 flex flex-col">
                  <TopProcessesCard 
                    processes={processes}
                    onKillProcess={handleKillProcess}
                    onNavigateProcesses={() => setTab('processes')}
                    onRefresh={fetchProcessesAndServices}
                  />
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
              deployments={visibleDeployments}
              hasAnyDeployments={deployments.length > 0}
              focusTrigger={deployFocusTrigger}
              onHideApp={handleHideApp}
              onShowAllHiddenApps={handleShowAllHiddenApps}
              onOpenDeploy={() => setDeployOpen(true)}
              onAction={handleDeploymentAction}
              onOpenLogs={(app) => setSelectedLogsApp(app)}
              onRefresh={fetchDeployments}
            />
          )}

          {/* TAB: APPLICATION RUNTIME LOGS */}
          {currentTab === 'applogs' && (
            <ApplicationLogsView 
              deployments={visibleDeployments}
              onOpenTerminalWithCmd={(cmd) => {
                setTerminalInitialCmd(cmd);
                setTab('terminal');
                showNotification(`Transferred command to Web Terminal: ${cmd}`);
              }}
            />
          )}

          {/* TAB 4: WEB TERMINAL */}
          {currentTab === 'terminal' && (
            <TerminalView 
              vpsStatus={vpsStatus} 
              initialCommand={terminalInitialCmd}
              onConsumeInitialCommand={() => setTerminalInitialCmd('')}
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
              onOpenTerminalWithCmd={(cmd) => {
                setTerminalInitialCmd(cmd);
                setTab('terminal');
                showNotification(`Opened service logs in Web Terminal: ${cmd}`);
              }}
            />
          )}

          {/* TAB: FIREWALL & PORT SECURITY */}
          {currentTab === 'security' && (
            <FirewallSecurityView 
              vpsStatus={vpsStatus} 
              showNotification={showNotification}
            />
          )}

          {/* TAB: SSL CERTIFICATES & HTTPS */}
          {currentTab === 'ssl' && (
            <SslCertificatesView 
              vpsStatus={vpsStatus} 
              showNotification={showNotification}
            />
          )}

          {/* TAB 6: FILE MANAGER & CODE EDITOR */}
          {currentTab === 'files' && (
            <FileManagerView key={vpsStatus?.connected ? `live-${vpsStatus?.host || ''}` : 'demo'} />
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
        existingDeployments={deployments}
      />

      <LogsModal 
        isOpen={!!selectedLogsApp} 
        onClose={() => setSelectedLogsApp(null)} 
        app={(selectedLogsApp && deployments.find((d) => d.id === selectedLogsApp.id)) || selectedLogsApp} 
      />

      <TwoFactorModal
        isOpen={isTwoFactorOpen}
        onClose={() => setTwoFactorOpen(false)}
        showNotification={showNotification}
      />
    </div>
  );
}
