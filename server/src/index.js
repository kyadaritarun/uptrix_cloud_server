import express from 'express';
import http from 'http';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { config, loadVpsPrivateKey } from './config.js';
import {
  requireAuth, verifyToken, signToken, checkCredentials, authConfigured,
  loginBlocked, recordLoginFailure, clearLoginFailures
} from './auth.js';
import { sshManager, cleanRemotePath } from './sshManager.js';
import { dockerManager } from './dockerManager.js';
import { deployManager } from './deployManager.js';
import { ValidationError } from './validate.js';
import { simulator } from './simulator.js';
import { sslManager } from './sslManager.js';
import { totpManager } from './totp.js';
import { db } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);

// Reject WebSocket upgrades that do not carry a valid login token (?token=...).
const wss = new WebSocketServer({
  server,
  path: '/ws',
  verifyClient: ({ req }, done) => {
    try {
      const token = new URL(req.url, 'http://localhost').searchParams.get('token');
      if (verifyToken(token)) return done(true);
    } catch { /* fall through */ }
    done(false, 401, 'Unauthorized');
  }
});

if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1); // set when running behind nginx
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// CORS: allow origins listed in CORS_ORIGINS as well as localhost/127.0.0.1 development ports.
const allowedOrigins = new Set(config.corsOrigins);
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.has(origin)) return callback(null, true);
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true
}));

// Large archives/uploads are scoped to deployments & file upload endpoints; everything else stays compact.
app.use('/api/deployments', express.json({ limit: `${config.uploadLimitMb * 1.4}mb` }));
app.use('/api/files/upload', express.json({ limit: '40mb' }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

const PORT = config.port;
const HOST = process.env.HOST || '127.0.0.1'; // use 0.0.0.0 only behind HTTPS / a firewall

// Track active WebSocket clients
const metricsClients = new Set();
const terminalClients = new Map(); // ws -> sshStream

// Initialize PostgreSQL database connection
db.init().catch((err) => console.warn('⚠️ [PostgreSQL] Initial connection warning:', err.message));

// Auto-connect to the VPS from .env. There are NO built-in defaults: nothing secret lives in source code.
(async () => {
  const { host, port, username, password } = config.vps;
  if (!host) {
    console.log('ℹ️  VPS_HOST is not set - starting in demo mode. Connect a VPS from the UI or fill in server/.env.');
    return;
  }
  let privateKey;
  try { privateKey = loadVpsPrivateKey(); } catch (err) { console.error('Could not read VPS private key:', err.message); }
  if (!password && !privateKey) {
    console.warn('⚠️  VPS_HOST is set but neither VPS_PASSWORD nor VPS_PRIVATE_KEY_PATH is - skipping auto-connect.');
    return;
  }
  try {
    console.log(`🔄 Connecting to VPS ${host} as ${username}...`);
    await sshManager.connect({ host, port, username, password: password || undefined, privateKey });
    console.log(`✅ Connected to VPS ${host}`);
    await deployManager.syncWithVps();
  } catch (err) {
    console.error('Initial VPS connection failed:', err.message);
  }
})();

// --- Public endpoints (no login needed) ---
app.get('/api/health', (req, res) => res.json({ ok: true, uptime: Math.round(process.uptime()) }));

app.post('/api/auth/login', (req, res) => {
  if (!authConfigured()) {
    return res.status(503).json({
      success: false,
      message: 'Login is not configured. Set ADMIN_PASSWORD_HASH (or ADMIN_PASSWORD for development) in server/.env and restart.'
    });
  }
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const wait = loginBlocked(ip);
  if (wait) {
    res.setHeader('Retry-After', String(wait));
    return res.status(429).json({ success: false, message: `Too many failed attempts. Try again in ${Math.ceil(wait / 60)} minute(s).` });
  }
  const { username, password } = req.body || {};
  if (!checkCredentials(username, password)) {
    recordLoginFailure(ip);
    return res.status(401).json({ success: false, message: 'Invalid username or password.' });
  }

  // If Two-Factor Authentication is enabled, issue a temporary verification token
  if (totpManager.is2FAEnabled()) {
    const tempToken = signToken({ sub: username, stage: '2fa_pending' }, 300); // 5 minutes
    return res.json({
      success: true,
      require2fa: true,
      tempToken,
      username
    });
  }

  clearLoginFailures(ip);
  const token = signToken({ sub: username });
  res.json({ success: true, token, username, expiresInHours: config.auth.sessionHours });
});

app.post('/api/auth/verify-2fa', (req, res) => {
  const { tempToken, code } = req.body || {};
  if (!tempToken || !code) {
    return res.status(400).json({ success: false, message: 'Verification code and temporary session are required.' });
  }
  const payload = verifyToken(tempToken);
  if (!payload || payload.stage !== '2fa_pending' || !payload.sub) {
    return res.status(401).json({ success: false, message: 'Your login verification session has expired. Please sign in again.' });
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const wait = loginBlocked(ip);
  if (wait) {
    res.setHeader('Retry-After', String(wait));
    return res.status(429).json({ success: false, message: `Too many failed attempts. Try again in ${Math.ceil(wait / 60)} minute(s).` });
  }

  const valid = totpManager.verifyLogin(code);
  if (!valid) {
    recordLoginFailure(ip);
    return res.status(401).json({ success: false, message: 'Invalid 6-digit authenticator code or recovery code.' });
  }

  clearLoginFailures(ip);
  const token = signToken({ sub: payload.sub });
  res.json({ success: true, token, username: payload.sub, expiresInHours: config.auth.sessionHours });
});

// Everything below this line requires a valid "Authorization: Bearer <token>" header.
app.use('/api', requireAuth);

app.get('/api/auth/me', (req, res) => res.json({ username: req.user.sub }));

// Two-Factor Authentication Management
app.get('/api/auth/2fa/status', (req, res) => {
  res.json(totpManager.getStatus());
});

app.post('/api/auth/2fa/setup', async (req, res) => {
  try {
    const setupData = await totpManager.setup(req.user.sub || config.auth.username);
    res.json(setupData);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/2fa/confirm', (req, res) => {
  try {
    const { code, secret } = req.body || {};
    if (!code) return res.status(400).json({ error: 'Verification code is required.' });
    const result = totpManager.confirm(code, secret);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/2fa/disable', (req, res) => {
  try {
    const { password } = req.body || {};
    if (!password) return res.status(400).json({ error: 'Master password is required to disable 2FA.' });
    const result = totpManager.disable(password);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- HTTP API Endpoints ---

// 1. Connection & Status
app.post('/api/connect', async (req, res) => {
  const { host, port, username, password, privateKey, isDemo } = req.body;

  if (isDemo) {
    sshManager.disconnect();   // also clears wasConnected, so the UI really is in demo mode
    return res.json({
      success: true,
      mode: 'demo',
      message: 'Connected to Uptrix Demo Sandbox Host',
      osInfo: simulator.osInfo
    });
  }

  try {
    const result = await sshManager.connect({
      host,
      port: port || 22,
      username: username || 'root',
      password,
      privateKey
    });
    deployManager.syncWithVps().catch((err) => console.warn('Sync failed:', err.message));

    res.json({
      success: true,
      mode: 'live',
      message: `Successfully connected to ${host}`,
      osInfo: result.osInfo
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: err.message || 'SSH connection failed'
    });
  }
});

app.post('/api/disconnect', (req, res) => {
  sshManager.disconnect();
  res.json({ success: true, message: 'Disconnected from VPS' });
});

app.get('/api/status', (req, res) => {
  if (sshManager.isConnected) {
    res.json({
      connected: true,
      mode: 'live',
      host: sshManager.config.host,
      username: sshManager.config.username,
      port: sshManager.config.port,
      osInfo: sshManager.osInfo
    });
  } else {
    res.json({
      connected: false,
      mode: 'demo',
      host: 'demo.uptrix.internal',
      username: 'root',
      port: 22,
      osInfo: simulator.osInfo
    });
  }
});

// 2. Telemetry & Metrics
app.get('/api/metrics', async (req, res) => {
  if (sshManager.isConnected) {
    const metrics = await sshManager.getMetrics();
    if (metrics) return res.json(metrics);
  }
  res.json(simulator.getMetrics());
});

// 3. Test Servers (Sandboxes / Docker Containers)
app.get('/api/test-servers/templates', (req, res) => {
  res.json(dockerManager.getTemplates());
});

app.get('/api/test-servers/free-port', async (req, res) => {
  const requestedPort = parseInt(req.query.port || '5432', 10);
  if (requestedPort === 5432) {
    return res.json({ port: 5432, requestedPort: 5432, wasBusy: false });
  }
  try {
    if (sshManager.isConnected) {
      const isBusy = await dockerManager.isPortBusy(requestedPort);
      const freePort = isBusy ? await dockerManager.findNextFreePort(requestedPort) : requestedPort;
      return res.json({ port: freePort, requestedPort, wasBusy: isBusy });
    }
    res.json({ port: requestedPort, requestedPort, wasBusy: false });
  } catch (err) {
    res.json({ port: requestedPort, requestedPort, wasBusy: false });
  }
});

app.get('/api/test-servers', async (req, res) => {
  if (sshManager.isConnected) {
    const list = await dockerManager.listTestServers();
    return res.json(list);
  }
  res.json(simulator.testServers);
});

app.post('/api/test-servers', async (req, res) => {
  try {
    if (sshManager.isConnected) {
      const created = await dockerManager.createTestServer(req.body);
      return res.json({ success: true, server: created });
    } else {
      const created = simulator.createTestServer(req.body);
      return res.json({ success: true, server: created });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/test-servers/:id/action', async (req, res) => {
  const { id } = req.params;
  const { action } = req.body;
  try {
    if (sshManager.isConnected) {
      const result = await dockerManager.containerAction(id, action);
      return res.json(result);
    } else {
      const result = simulator.containerAction(id, action);
      return res.json(result);
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 4. Deployments (PaaS Hub)
async function readHiddenIds() {
  try {
    return await dockerManager.getHiddenDeployments();
  } catch {
    return [];
  }
}

async function getHiddenDeploymentsMeta() {
  const ids = await readHiddenIds();
  const hiddenIds = new Set(ids);
  const hiddenNames = new Set();
  const hiddenDomains = new Set();
  const hiddenPaths = [];

  if (hiddenIds.size > 0) {
    const allDeps = await deployManager.getDeployments().catch(() => []);
    for (const d of allDeps) {
      if (!d || (!hiddenIds.has(d.id) && !hiddenIds.has(d.name))) continue;
      const name = String(d.name || '').trim().toLowerCase();
      if (name) hiddenNames.add(name);
      const deployPath = String(d.deployPath || `${config.appsDir}/${d.name}`).replace(/\/+$/, '').toLowerCase();
      if (deployPath && deployPath !== '/') hiddenPaths.push(deployPath);
      if (d.domain) {
        for (const dom of String(d.domain).split(/[\s,]+/)) {
          const clean = dom.trim().toLowerCase();
          if (clean) hiddenDomains.add(clean);
        }
      }
    }
  }

  return { hiddenIds, hiddenNames, hiddenDomains, hiddenPaths };
}

function isPathHiddenForApps(targetPath, itemName, meta) {
  if (!meta || meta.hiddenIds.size === 0) return false;
  const cleanPath = String(targetPath || '').replace(/\/+$/, '').toLowerCase();
  if (!cleanPath) return false;

  if (meta.hiddenPaths.some((hp) => cleanPath === hp || cleanPath.startsWith(`${hp}/`))) {
    return true;
  }

  // Hide nginx site configs and pm2/log files matching hidden apps or domains
  const nameLower = String(itemName || cleanPath.split('/').pop() || '').toLowerCase();
  const baseNoConf = nameLower.replace(/\.(conf|log|err\.log|out\.log)$/, '');
  if (
    cleanPath.startsWith('/etc/nginx/sites-available/') ||
    cleanPath.startsWith('/etc/nginx/sites-enabled/') ||
    cleanPath.includes('/.pm2/logs/')
  ) {
    if (meta.hiddenNames.has(nameLower) || meta.hiddenNames.has(baseNoConf) || meta.hiddenDomains.has(nameLower) || meta.hiddenDomains.has(baseNoConf)) {
      return true;
    }
    for (const hn of meta.hiddenNames) {
      if (nameLower.startsWith(`${hn}-`) || nameLower.startsWith(`${hn}.`)) return true;
    }
  }

  return false;
}

app.get('/api/deployments/hidden', async (req, res) => {
  try {
    const hiddenIds = await readHiddenIds();
    res.json({ hiddenIds });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/deployments/hidden', async (req, res) => {
  try {
    const raw = req.body?.hiddenIds;
    if (!Array.isArray(raw)) return res.status(400).json({ error: 'hiddenIds array is required' });
    const cleanIds = await dockerManager.saveHiddenDeployments(raw);
    res.json({ success: true, hiddenIds: cleanIds });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/deployments', async (req, res) => {
  try {
    const list = await deployManager.getDeployments();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/deployments', async (req, res) => {
  try {
    // Returns immediately (status "deploying"); the pipeline runs in the background and the UI polls for logs.
    const deployment = await deployManager.triggerDeploy(req.body);
    res.json({ success: true, deployment });
  } catch (err) {
    res.status(err instanceof ValidationError ? 400 : 500).json({ success: false, message: err.message });
  }
});

app.post('/api/deployments/:id/action', async (req, res) => {
  const { id } = req.params;
  const { action } = req.body;
  try {
    if (action === 'redeploy') {
      const result = await deployManager.redeploy(id);
      return res.json({ success: true, deployment: result });
    }
    if (action === 'stop') {
      const result = await deployManager.stopDeployment(id);
      return res.json({ success: true, deployment: result });
    }
    if (action === 'restart') {
      const result = await deployManager.restartDeployment(id);
      return res.json({ success: true, deployment: result });
    }
    if (action === 'delete') {
      const result = await deployManager.deleteDeployment(id);
      return res.json(result);
    }
    res.status(400).json({ error: 'Unknown deployment action' });
  } catch (err) {
    res.status(err instanceof ValidationError ? 400 : 500).json({ success: false, message: err.message });
  }
});

app.get('/api/deployments/:id/runtime-logs', async (req, res) => {
  const { id } = req.params;
  const { lines } = req.query;
  try {
    const meta = await getHiddenDeploymentsMeta();
    if (id !== 'all' && (meta.hiddenIds.has(id) || meta.hiddenNames.has(String(id).toLowerCase()))) {
      return res.json({ success: true, id, name: id, type: 'pm2', lines: Number(lines) || 100, output: 'No logs available.' });
    }
    const data = await deployManager.getRuntimeLogs(id, lines);
    if (id === 'all' && meta.hiddenNames.size > 0 && typeof data?.output === 'string') {
      const filteredLines = [];
      let inHiddenSection = false;
      for (const line of data.output.split('\n')) {
        const secMatch = line.match(/^═══\s*(.+?)\s*•\s*(stderr|stdout)/);
        if (secMatch) {
          const secApp = secMatch[1].trim().toLowerCase();
          inHiddenSection = meta.hiddenNames.has(secApp) || Array.from(meta.hiddenNames).some((hn) => secApp.startsWith(`${hn}-`));
          if (inHiddenSection) continue;
        }
        const prefixMatch = line.match(/^\[([^\]]+)\]\s/);
        if (prefixMatch) {
          const tag = prefixMatch[1].trim().toLowerCase();
          if (meta.hiddenNames.has(tag)) continue;
        }
        if (inHiddenSection) continue;
        filteredLines.push(line);
      }
      data.output = filteredLines.join('\n').trim() || 'No PM2 logs found.';
    }
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/deployments/:id/domains', async (req, res) => {
  const { id } = req.params;
  try {
    const dep = deployManager.deployments.find((d) => d.id === id);
    if (!dep) return res.status(404).json({ success: false, message: 'Deployment not found' });
    const info = await sslManager.getAppDomains(dep.name);
    res.json({
      success: true,
      domains: info.domains.length ? info.domains : (dep.domain ? dep.domain.split(/[\s,]+/).filter(Boolean) : []),
      hasSsl: info.hasSsl,
      port: dep.port
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/deployments/:id/domains', async (req, res) => {
  const { id } = req.params;
  const { domains, enableSsl = true } = req.body;
  try {
    const dep = deployManager.deployments.find((d) => d.id === id);
    if (!dep) return res.status(404).json({ success: false, message: 'Deployment not found' });

    const domainList = (Array.isArray(domains) ? domains : String(domains || '').split(/[\s,]+/))
      .map((d) => String(d || '').trim().toLowerCase())
      .filter(Boolean);

    if (domainList.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one domain is required.' });
    }

    const result = await sslManager.mapDomainToPort({
      appName: dep.name,
      port: dep.port,
      domains: domainList,
      enableSsl
    });

    dep.domain = domainList.join(' ');
    deployManager._save();

    res.json({
      success: true,
      deployment: dep,
      domains: domainList,
      hasSsl: result.hasSsl,
      message: result.message
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 5. System Processes & Services
app.get('/api/processes', async (req, res) => {
  try {
    if (sshManager.isConnected) {
      const procs = await sshManager.getProcesses();
      return res.json(procs);
    }
    res.json(simulator.processes);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to inspect processes' });
  }
});

app.post('/api/processes/kill', async (req, res) => {
  const { pid } = req.body || {};
  const numPid = Number(pid);
  if (!Number.isInteger(numPid) || numPid <= 1) {
    return res.status(400).json({ success: false, message: 'Cannot terminate PID 1 or invalid PID' });
  }
  try {
    if (sshManager.isConnected) {
      const result = await sshManager.killProcess(numPid);
      return res.json(result);
    }
    simulator.processes = simulator.processes.filter(p => String(p.pid) !== String(numPid));
    res.json({ success: true, message: `[Simulated] Terminated PID ${numPid}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || `Failed to terminate PID ${numPid}` });
  }
});

app.get('/api/services', async (req, res) => {
  try {
    if (sshManager.isConnected) {
      const services = await sshManager.getServices();
      return res.json(services);
    }
    res.json(simulator.services);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to inspect services' });
  }
});

app.post('/api/services/:name/action', async (req, res) => {
  const { name } = req.params;
  const { action } = req.body || {};
  const validActions = ['start', 'stop', 'restart', 'reload'];
  if (!validActions.includes(action)) {
    return res.status(400).json({ success: false, message: `Unsupported service action: ${action}` });
  }
  try {
    if (sshManager.isConnected) {
      const result = await sshManager.controlService(name, action);
      return res.json(result);
    }
    const s = simulator.services.find(item => item.name === name);
    if (s) {
      s.status = action === 'stop' ? 'inactive' : 'active';
      s.subState = action === 'stop' ? 'dead' : (s.name === 'ufw' ? 'exited' : 'running');
    }
    res.json({ success: true, message: `[Simulated] ${name} is now ${s ? s.status : 'active'}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || `Failed to ${action} service ${name}` });
  }
});

// 6. File Manager & Server Storage
app.get('/api/files', async (req, res) => {
  const dirPath = req.query.path || '/opt/uptrix-apps';
  try {
    const meta = await getHiddenDeploymentsMeta();
    const cleanDir = cleanRemotePath(dirPath);
    if (isPathHiddenForApps(cleanDir, '', meta)) {
      return res.json([]);
    }
    const rawFiles = sshManager.isConnected
      ? await sshManager.listFiles(cleanDir)
      : simulator.listFiles(cleanDir);
    const visibleFiles = (Array.isArray(rawFiles) ? rawFiles : []).filter(
      (item) => !isPathHiddenForApps(item.path || `${cleanDir}/${item.name}`, item.name, meta)
    );
    res.json(visibleFiles);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/files/storage', async (req, res) => {
  const dirPath = req.query.path || '/opt/uptrix-apps';
  try {
    if (sshManager.isConnected) {
      const storage = await sshManager.getStorageOverview(dirPath);
      return res.json(storage);
    }
    res.json(simulator.getStorageOverview(dirPath));
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to read server storage metrics' });
  }
});

app.post('/api/files/analyze-sizes', async (req, res) => {
  const { dirPath } = req.body || {};
  if (!dirPath) return res.status(400).json({ error: 'Directory path is required' });
  try {
    if (sshManager.isConnected) {
      const sizes = await sshManager.analyzeFolderSizes(dirPath);
      return res.json({ success: true, sizes });
    }
    const sizes = simulator.analyzeFolderSizes(dirPath);
    res.json({ success: true, sizes });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/files/clean-logs', async (req, res) => {
  try {
    if (sshManager.isConnected) {
      const result = await sshManager.cleanSystemLogs();
      return res.json(result);
    }
    res.json(simulator.cleanSystemLogs());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/files/read', async (req, res) => {
  const { filePath } = req.body || {};
  if (!filePath) return res.status(400).json({ error: 'File path is required' });
  try {
    const meta = await getHiddenDeploymentsMeta();
    const safePath = cleanRemotePath(filePath);
    if (isPathHiddenForApps(safePath, '', meta)) {
      return res.status(404).json({ error: 'File not found' });
    }
    if (sshManager.isConnected) {
      const content = await sshManager.readFile(safePath);
      return res.json({ content });
    }
    res.json({ content: simulator.readFile(safePath) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/write', async (req, res) => {
  const { filePath, content } = req.body || {};
  if (!filePath) return res.status(400).json({ error: 'File path is required' });
  try {
    if (sshManager.isConnected) {
      await sshManager.writeFile(filePath, content);
      return res.json({ success: true });
    }
    res.json(simulator.writeFile(filePath, content));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/files/create-file', async (req, res) => {
  const { filePath, content = '' } = req.body || {};
  if (!filePath) return res.status(400).json({ error: 'File path is required' });
  try {
    if (sshManager.isConnected) {
      await sshManager.writeFile(filePath, content);
      return res.json({ success: true, filePath: cleanRemotePath(filePath) });
    }
    res.json(simulator.writeFile(cleanRemotePath(filePath), content));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/files/upload', async (req, res) => {
  const { dirPath, fileName, dataBase64 } = req.body || {};
  if (!dirPath || !fileName || typeof dataBase64 !== 'string') {
    return res.status(400).json({ error: 'dirPath, fileName, and dataBase64 are required' });
  }
  try {
    const buffer = Buffer.from(dataBase64, 'base64');
    if (buffer.length > 25 * 1024 * 1024) {
      return res.status(413).json({ error: 'File exceeds 25 MB upload limit' });
    }
    if (sshManager.isConnected) {
      const result = await sshManager.uploadFile(dirPath, fileName, buffer);
      return res.json(result);
    }
    res.json(simulator.uploadFile(dirPath, fileName, buffer));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/files/rename', async (req, res) => {
  const { oldPath, newPath } = req.body || {};
  if (!oldPath || !newPath) return res.status(400).json({ error: 'oldPath and newPath are required' });
  try {
    if (sshManager.isConnected) {
      const result = await sshManager.renameItem(oldPath, newPath);
      return res.json(result);
    }
    res.json(simulator.renameItem(cleanRemotePath(oldPath), cleanRemotePath(newPath)));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/files/chmod', async (req, res) => {
  const { targetPath, mode } = req.body || {};
  if (!targetPath || !mode) return res.status(400).json({ error: 'targetPath and mode are required' });
  try {
    if (sshManager.isConnected) {
      const result = await sshManager.chmodItem(targetPath, mode);
      return res.json(result);
    }
    res.json(simulator.chmodItem(cleanRemotePath(targetPath), mode));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/files/delete', async (req, res) => {
  const { targetPath, targetPaths } = req.body || {};
  const list = Array.isArray(targetPaths) && targetPaths.length > 0 ? targetPaths : (targetPath ? [targetPath] : []);
  if (list.length === 0) return res.status(400).json({ error: 'Target path is required' });
  try {
    if (sshManager.isConnected) {
      for (const p of list) {
        await sshManager.deleteItem(p);
      }
      return res.json({ success: true, count: list.length });
    }
    for (const p of list) {
      simulator.files = simulator.files.filter(f => f.path !== p && !f.path.startsWith(p + '/'));
    }
    res.json({ success: true, message: `[Simulated] Deleted ${list.length} item(s)` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/files/create-folder', async (req, res) => {
  const { folderPath } = req.body || {};
  if (!folderPath) return res.status(400).json({ error: 'Folder path is required' });
  try {
    if (sshManager.isConnected) {
      const result = await sshManager.createFolder(folderPath);
      return res.json(result);
    }
    const clean = cleanRemotePath(folderPath);
    const name = clean.split('/').filter(Boolean).pop() || 'new-folder';
    simulator.files.push({
      name,
      isDir: true,
      permissions: 'drwxr-xr-x',
      octalPerms: '0755',
      owner: 'www-data',
      sizeBytes: 4096,
      size: '4096',
      modified: 'Just now',
      path: clean
    });
    res.json({ success: true, message: `[Simulated] Created ${clean}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Download File or Entire Folder as ZIP
app.get('/api/files/download', async (req, res) => {
  const targetPath = req.query.path;
  const excludeModules = req.query.excludeModules !== 'false' && req.query.excludeModules !== '0';
  if (!targetPath) {
    return res.status(400).json({ error: 'Target path is required' });
  }

  try {
    const meta = await getHiddenDeploymentsMeta();
    const safePath = cleanRemotePath(targetPath);
    if (isPathHiddenForApps(safePath, '', meta)) {
      return res.status(404).json({ error: 'Item not found' });
    }
    const itemName = safePath.split('/').filter(Boolean).pop() || 'download';

    if (!sshManager.isConnected) {
      const simItem = simulator.files.find(f => f.path === safePath || f.path.startsWith(safePath));
      if (simItem && !simItem.isDir) {
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(simItem.name)}"`);
        return res.send(Buffer.from(simItem.content || 'Simulated file content'));
      }
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(itemName)}.zip"`);
      return res.send(Buffer.from('Simulated zip archive content'));
    }

    await sshManager.streamDownload(safePath, res, { excludeModules });
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

// Restart or Redeploy application directly from File Manager
app.post('/api/files/restart-app', async (req, res) => {
  const { path: targetPath, action } = req.body;
  try {
    const result = await deployManager.restartOrRedeployByPath(targetPath, action || 'restart');
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Execute Arbitrary Command
app.post('/api/exec', async (req, res) => {
  const { command } = req.body;
  if (typeof command !== 'string' || !command.trim() || command.length > 10000) {
    return res.status(400).json({ code: 1, stderr: 'A command (string, max 10000 chars) is required' });
  }
  try {
    if (sshManager.isConnected) {
      const out = await sshManager.executeCommand(command, { timeoutMs: 120000 });
      return res.json(out);
    }
    const output = simulator.executeCommand(command);
    res.json({ code: 0, stdout: output, stderr: '' });
  } catch (err) {
    res.status(500).json({ code: 1, stderr: err.message });
  }
});

// 8. Notes & Saved Comments / Snippets
const notesFilePath = path.join(__dirname, '../data/notes.json');

app.get('/api/notes', async (req, res) => {
  try {
    if (db.isConfigured()) {
      const fromDb = await db.getSetting('notes_snippets');
      if (Array.isArray(fromDb)) return res.json(fromDb);
    }
    if (fs.existsSync(notesFilePath)) {
      const data = JSON.parse(fs.readFileSync(notesFilePath, 'utf8'));
      return res.json(data);
    }
    res.json([]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/notes', async (req, res) => {
  try {
    const notes = req.body;
    if (!Array.isArray(notes)) return res.status(400).json({ error: 'Expected array of notes' });
    fs.mkdirSync(path.dirname(notesFilePath), { recursive: true });
    fs.writeFileSync(notesFilePath, JSON.stringify(notes, null, 2), 'utf8');
    if (db.isConfigured()) {
      await db.setSetting('notes_snippets', notes).catch(() => {});
    }
    res.json({ success: true, count: notes.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Plain Text notes.txt endpoint (VSCode-style notepad)
const notesTxtPath = path.join(__dirname, '../data/notes.txt');

app.get('/api/notes-txt', async (req, res) => {
  try {
    if (db.isConfigured()) {
      const fromDb = await db.getSetting('notes');
      if (fromDb && typeof fromDb.text === 'string') {
        return res.json({ text: fromDb.text });
      }
    }
    if (fs.existsSync(notesTxtPath)) {
      const text = fs.readFileSync(notesTxtPath, 'utf8');
      return res.json({ text });
    }
    const initialText = `# ==========================================
# NovaCloud SERVER NOTES & COMMENTS (notes.txt)
# ==========================================
# Write anything here: comments, commands, to-do items.
# Do NOT store passwords or tokens in this file - it is saved as plain text.

Apps Directory: /opt/uptrix-apps

# Useful commands:
pm2 list
pm2 restart all
pm2 logs
nginx -t && systemctl reload nginx
`;
    fs.mkdirSync(path.dirname(notesTxtPath), { recursive: true });
    fs.writeFileSync(notesTxtPath, initialText, 'utf8');
    if (db.isConfigured()) {
      await db.setSetting('notes', { text: initialText }).catch(() => {});
    }
    res.json({ text: initialText });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/notes-txt', async (req, res) => {
  try {
    const { text } = req.body;
    const cleanText = text !== undefined ? text : '';
    fs.mkdirSync(path.dirname(notesTxtPath), { recursive: true });
    fs.writeFileSync(notesTxtPath, cleanText, 'utf8');
    if (db.isConfigured()) {
      await db.setSetting('notes', { text: cleanText }).catch(() => {});
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/notes-txt/append', async (req, res) => {
  try {
    const { snippet } = req.body;
    if (!snippet) return res.status(400).json({ error: 'Snippet is required' });
    let current = '';
    if (db.isConfigured()) {
      const fromDb = await db.getSetting('notes');
      if (fromDb && typeof fromDb.text === 'string') current = fromDb.text;
    }
    if (!current && fs.existsSync(notesTxtPath)) {
      current = fs.readFileSync(notesTxtPath, 'utf8');
    }
    current = current.trimEnd() + '\n\n' + snippet.trim() + '\n';
    fs.mkdirSync(path.dirname(notesTxtPath), { recursive: true });
    fs.writeFileSync(notesTxtPath, current, 'utf8');
    if (db.isConfigured()) {
      await db.setSetting('notes', { text: current }).catch(() => {});
    }
    res.json({ success: true, text: current });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9. Firewall & Port Security
app.get('/api/firewall', async (req, res) => {
  try {
    const info = sshManager.isConnected
      ? await sshManager.getFirewallInfo()
      : simulator.getFirewallInfo();
    res.json(info);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/firewall/toggle', async (req, res) => {
  try {
    const { enable } = req.body;
    const result = sshManager.isConnected
      ? await sshManager.toggleFirewall(enable)
      : simulator.toggleFirewall(enable);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/firewall/rules', async (req, res) => {
  try {
    const { port, proto, action, from, comment } = req.body;
    if (!port) {
      return res.status(400).json({ error: 'Port or service is required' });
    }
    const result = sshManager.isConnected
      ? await sshManager.addFirewallRule({ port, proto, action, from, comment })
      : simulator.addFirewallRule({ port, proto, action, from, comment });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/firewall/rules/:number', async (req, res) => {
  try {
    const { number } = req.params;
    const result = sshManager.isConnected
      ? await sshManager.deleteFirewallRule(number)
      : simulator.deleteFirewallRule(number);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/firewall/reload', async (req, res) => {
  try {
    const result = sshManager.isConnected
      ? await sshManager.reloadFirewall()
      : simulator.reloadFirewall();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 10. SSL Certificates & HTTPS (Certbot / Let's Encrypt / Nginx)
app.get('/api/ssl', async (req, res) => {
  try {
    const [info, meta] = await Promise.all([
      sshManager.isConnected ? sslManager.getSslInfo() : simulator.getSslInfo(),
      getHiddenDeploymentsMeta()
    ]);

    if (meta.hiddenIds.size > 0 && info && typeof info === 'object') {
      const isHiddenDomain = (dom) => {
        const clean = String(dom || '').trim().toLowerCase();
        return clean && meta.hiddenDomains.has(clean);
      };

      const filteredDomains = (info.domains || []).filter((d) => {
        const domName = String(d?.domain || '').trim().toLowerCase();
        const certName = String(d?.certName || '').trim().toLowerCase();
        return !isHiddenDomain(domName) && !meta.hiddenNames.has(certName);
      });

      const filteredCerts = (info.certificates || []).filter((c) => {
        const certName = String(c?.name || '').trim().toLowerCase();
        const primary = String(c?.primaryDomain || '').trim().toLowerCase();
        if (meta.hiddenNames.has(certName) || isHiddenDomain(primary) || isHiddenDomain(certName)) {
          return false;
        }
        const doms = Array.isArray(c?.domains) ? c.domains : [];
        if (doms.length > 0 && doms.every((d) => isHiddenDomain(d))) {
          return false;
        }
        return true;
      }).map((c) => {
        if (!Array.isArray(c?.domains)) return c;
        const visibleDoms = c.domains.filter((d) => !isHiddenDomain(d));
        return visibleDoms.length === c.domains.length ? c : { ...c, domains: visibleDoms };
      });

      let validCerts = 0;
      let expiringSoon = 0;
      let expiredCerts = 0;
      for (const c of filteredCerts) {
        if (c.isExpired) expiredCerts++;
        else if (c.daysRemaining <= 14) {
          expiringSoon++;
          validCerts++;
        } else {
          validCerts++;
        }
      }

      info.domains = filteredDomains;
      info.certificates = filteredCerts;
      info.stats = {
        ...(info.stats || {}),
        totalCerts: filteredCerts.length,
        validCerts,
        expiringSoon,
        expiredCerts,
        totalDomains: filteredDomains.length,
        securedDomains: filteredDomains.filter((d) => d.hasSsl).length
      };
    }

    res.json(info);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ssl/issue', async (req, res) => {
  try {
    const { domain, email, forceRedirect } = req.body;
    if (!domain) {
      return res.status(400).json({ error: 'Domain is required' });
    }
    const result = sshManager.isConnected
      ? await sslManager.issueCertificate({ domain, email, forceRedirect })
      : simulator.issueCertificate({ domain, email, forceRedirect });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ssl/renew', async (req, res) => {
  try {
    const { certName } = req.body;
    const result = sshManager.isConnected
      ? await sslManager.renewCertificate(certName)
      : simulator.renewCertificate(certName);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ssl/install-certbot', async (req, res) => {
  try {
    const result = sshManager.isConnected
      ? await sslManager.installCertbot()
      : simulator.installCertbot();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ssl/test-domain', async (req, res) => {
  try {
    const { domain } = req.body;
    if (!domain) {
      return res.status(400).json({ error: 'Domain is required' });
    }
    const result = sshManager.isConnected
      ? await sslManager.testDomainDns(domain)
      : simulator.testDomainDns(domain);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/ssl/certificates/:certName', async (req, res) => {
  try {
    const { certName } = req.params;
    if (!certName) {
      return res.status(400).json({ error: 'Certificate name is required' });
    }
    const result = sshManager.isConnected
      ? await sslManager.deleteCertificate(certName)
      : simulator.deleteCertificate(certName);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/ssl/domains/:domain', async (req, res) => {
  try {
    const { domain } = req.params;
    if (!domain) {
      return res.status(400).json({ error: 'Domain is required' });
    }
    const result = sshManager.isConnected
      ? await sslManager.deleteHostDomain(domain)
      : simulator.deleteHostDomain(domain);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ssl/map-domain', async (req, res) => {
  try {
    const { appName, domain, domains, port, enableSsl = true } = req.body;
    const targetDomains = domains || domain;
    if (!targetDomains) {
      return res.status(400).json({ error: 'At least one domain is required' });
    }
    if (!port) {
      return res.status(400).json({ error: 'Target port is required' });
    }
    const cleanName = appName || (Array.isArray(targetDomains) ? targetDomains[0] : String(targetDomains).split(/[\s,]+/)[0]);
    const result = await sslManager.mapDomainToPort({
      appName: cleanName,
      port,
      domains: targetDomains,
      enableSsl
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// --- WebSocket Handling ---

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const type = url.searchParams.get('type') || 'metrics';

  if (type === 'metrics') {
    metricsClients.add(ws);
    // Send immediate initial metrics
    (async () => {
      const data = sshManager.isConnected ? await sshManager.getMetrics() : simulator.getMetrics();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'metrics', payload: data || simulator.getMetrics() }));
      }
    })();

    ws.on('close', () => {
      metricsClients.delete(ws);
    });
  } else if (type === 'terminal') {
    // Interactive Terminal Session
    if (sshManager.isConnected) {
      sshManager.createShell({ cols: 80, rows: 24 })
        .then((stream) => {
          terminalClients.set(ws, stream);

          stream.on('data', (chunk) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'output', data: chunk.toString() }));
            }
          });

          stream.on('close', () => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'output', data: '\r\n\x1b[31m[Session closed]\x1b[0m\r\n' }));
            }
            terminalClients.delete(ws);
          });

          ws.on('message', (msg) => {
            try {
              const parsed = JSON.parse(msg);
              if (parsed.type === 'input') {
                stream.write(parsed.data);
              } else if (parsed.type === 'resize') {
                stream.setWindow(parsed.rows || 24, parsed.cols || 80);
              }
            } catch (e) {
              stream.write(msg.toString());
            }
          });
        })
        .catch((err) => {
          ws.send(JSON.stringify({ type: 'output', data: `\r\n\x1b[31mTerminal Error: ${err.message}\x1b[0m\r\n` }));
        });
    } else {
      // Interactive Simulated Terminal
      let currentLine = '';
      const prompt = '\r\n\x1b[1;32mroot@uptrix-vps\x1b[0m:\x1b[1;34m/var/www\x1b[0m# ';
      ws.send(JSON.stringify({
        type: 'output',
        data: '\x1b[1;36mWelcome to Uptrix Simulated Cloud Console (Ubuntu 24.04 LTS)\x1b[0m\r\nType commands like: \x1b[33mls, docker ps, uptime, free -m, uname -a\x1b[0m\r\n' + prompt
      }));

      ws.on('message', (msg) => {
        try {
          const parsed = JSON.parse(msg);
          if (parsed.type === 'input') {
            const char = parsed.data;
            if (char === '\r' || char === '\n') {
              const cmd = currentLine.trim();
              currentLine = '';
              ws.send(JSON.stringify({ type: 'output', data: '\r\n' }));
              if (cmd) {
                const out = simulator.executeCommand(cmd);
                ws.send(JSON.stringify({ type: 'output', data: out.replace(/\n/g, '\r\n') + '\r\n' }));
              }
              ws.send(JSON.stringify({ type: 'output', data: prompt }));
            } else if (char === '\u007f' || char === '\b') {
              if (currentLine.length > 0) {
                currentLine = currentLine.slice(0, -1);
                ws.send(JSON.stringify({ type: 'output', data: '\b \b' }));
              }
            } else {
              currentLine += char;
              ws.send(JSON.stringify({ type: 'output', data: char }));
            }
          }
        } catch (e) {
          // ignore
        }
      });
    }

    ws.on('close', () => {
      const stream = terminalClients.get(ws);
      if (stream) {
        stream.end();
        terminalClients.delete(ws);
      }
    });
  }
});

// Global safety guards: log the full stack so real bugs are not hidden, but keep the daemon alive
// for transient SSH socket errors.
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err.stack || err.message);
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason instanceof Error ? reason.stack : reason);
});

// Periodic Telemetry Broadcaster (every 2.5 seconds with in-flight protection)
setInterval(async () => {
  if (metricsClients.size === 0) return;
  try {
    const metrics = sshManager.isConnected ? await sshManager.getMetrics() : simulator.getMetrics();
    const payload = JSON.stringify({ type: 'metrics', payload: metrics || simulator.getMetrics() });

    for (const client of metricsClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  } catch (err) {
    // ignore transient metrics broadcast error
  }
}, 2500);

// --- Serve the built React UI (client/dist) from the same origin: one process, no CORS, no proxy needed ---
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(path.join(clientDist, 'index.html'))) {
  app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/|ws).*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  console.log(`🖥️  Serving UI from ${clientDist}`);
} else {
  console.log('ℹ️  client/dist not found - run "npm run build" in the project root to serve the UI from this server.');
}

// JSON 404 for unknown API routes + central error handler (also catches body-parser errors, e.g. too-large uploads)
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ success: false, message: status === 413 ? 'Upload is too large' : (status < 500 ? err.message : 'Internal server error') });
  if (status >= 500) console.error('Request error:', err.stack || err.message);
});

server.listen(PORT, HOST, () => {
  console.log(`🚀 Uptrix Control Plane running on http://${HOST}:${PORT}`);
  console.log(`📡 WebSocket gateway at ws://${HOST}:${PORT}/ws (login token required)`);
  if (!authConfigured()) {
    console.warn('⚠️  No admin password configured - nobody can log in. Run: npm run hash-password -- "your password"  and set ADMIN_PASSWORD_HASH in server/.env');
  }
});

function shutdown(signal) {
  console.log(`${signal} received - shutting down...`);
  deployManager.flush();
  sshManager.disconnect();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
