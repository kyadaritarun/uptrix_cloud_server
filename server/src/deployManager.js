import { EventEmitter } from 'events';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { sshManager, shQuote } from './sshManager.js';
import { config } from './config.js';
import {
  validateDeployConfig,
  ValidationError,
  stripUrlCredentials,
  maskSecrets,
  sanitizeAppName
} from './validate.js';
import { sslManager } from './sslManager.js';
import { db } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, '../data/deployments.json');

const MAX_LOG_LINES = 1000;
const STEP_TIMEOUT_MS = 15 * 60 * 1000; // npm install / builds can be slow, but never hang forever
const HEALTH_WAIT_SECONDS = 30;

/** Loads nvm / user-level bin dirs, because SSH "exec" sessions do not read ~/.bashrc. */
const PRELUDE = [
  'export NVM_DIR="$HOME/.nvm"',
  '[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null 2>&1',
  'export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:/usr/local/bin:$PATH"',
  'set -o pipefail',
  ''
].join('\n');

const INSTALL_INCLUDED = /\b(npm|yarn|pnpm)\s+(install|ci|i|add)\b/;
const DEFAULT_BUILD = /^\s*npm install\s*&&\s*npm run build\s*$/;
const DEFAULT_PY_BUILD = /^\s*pip3?\s+install\s+-r\s+requirements\.txt\s*$/;

class StepError extends Error {
  constructor(label, code, details) {
    super(`${label} failed${code !== undefined && code !== null ? ` (exit code ${code})` : ''}${details ? `:\n${details}` : ''}`);
    this.name = 'StepError';
    this.label = label;
    this.code = code;
    this.hint = '';
  }
}

const tail = (text, lines = 25) => {
  const all = String(text || '').trim().split('\n').filter((l) => l.trim());
  return all.slice(-lines).join('\n');
};

export function formatLogTime(d = new Date()) {
  const day = d.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
  return `${day} ${time} IST`;
}

class DeployManager extends EventEmitter {
  constructor() {
    super();
    this.deployments = [];
    this._saveTimer = null;
    this._activeDeployIds = new Set();
    this._dbSaveQueue = Promise.resolve();
    this._load();
    this._initDb();
  }

  get _deploying() {
    return this._activeDeployIds.size > 0;
  }

  _normalizeList(list) {
    return (Array.isArray(list) ? list : [])
      .filter((d) => d && d.id && d.name && sanitizeAppName(d.name) === d.name)
      .map((d) => {
        d.logs = d.logs || [];
        if (d.status === 'deploying') {
          d.status = 'failed';
          d.error = 'Interrupted: the control plane restarted while this deployment was running.';
          d.logs.push(`[${formatLogTime()}] ❌ ${d.error}`);
        }
        d.repoUrl = stripUrlCredentials(d.repoUrl);
        return d;
      });
  }

  _mergeByNewer(baseList, incomingList) {
    const map = new Map();
    for (const d of [...baseList, ...incomingList]) {
      if (!d || !d.name) continue;
      const existing = map.get(d.name);
      if (!existing) {
        map.set(d.name, d);
      } else {
        const dTime = new Date(d.lastDeployed || 0).getTime();
        const eTime = new Date(existing.lastDeployed || 0).getTime();
        if (dTime > eTime) {
          map.set(d.name, d);
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.lastDeployed || 0).getTime() - new Date(a.lastDeployed || 0).getTime()
    );
  }

  _enqueueDbSave(fn) {
    if (!db.isConfigured()) return Promise.resolve(false);
    const run = this._dbSaveQueue.then(fn, fn);
    this._dbSaveQueue = run.catch(() => {});
    return run;
  }

  async _initDb() {
    if (!db.isConfigured()) return;
    try {
      const list = await db.getAllDeployments();
      if (Array.isArray(list) && list.length > 0) {
        const fromDb = this._normalizeList(list);
        this.deployments = this._mergeByNewer(this.deployments, fromDb);
      }
    } catch (err) {
      console.warn('[PostgreSQL] Could not load deployments:', err.message);
    }
  }

  // ---------------------------------------------------------------- persistence
  _load() {
    try {
      if (!fs.existsSync(DATA_FILE)) return;
      const list = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      if (!Array.isArray(list)) return;
      this.deployments = this._normalizeList(list);
    } catch (err) {
      console.warn('Could not load deployments.json:', err.message);
    }
  }

  _save() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.flush();
    }, 250);
    this._saveTimer.unref?.();
  }

  flush() {
    try {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(this.deployments, null, 2), { encoding: 'utf8', mode: 0o600 });
      this._pushToVps().catch(() => {});
    } catch (err) {
      console.warn('Could not save deployments.json:', err.message);
    }
    if (db.isConfigured()) {
      const snapshot = [...this.deployments];
      this._enqueueDbSave(() => db.saveDeployments(snapshot)).catch((err) => {
        console.warn('[PostgreSQL] Could not save deployments to DB:', err.message);
      });
    }
  }

  async flushAsync() {
    clearTimeout(this._saveTimer);
    this._saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(this.deployments, null, 2), { encoding: 'utf8', mode: 0o600 });
      this._pushToVps().catch(() => {});
    } catch (err) {
      console.warn('Could not save deployments.json:', err.message);
    }
    if (db.isConfigured()) {
      const snapshot = [...this.deployments];
      try {
        await this._enqueueDbSave(() => db.saveDeployments(snapshot));
      } catch (err) {
        console.warn('[PostgreSQL] Could not save deployments to DB:', err.message);
      }
    }
  }

  async syncWithVps() {
    const remoteFile = `${config.appsDir}/.uptrix-deployments.json`;
    const fallbackFile = `${config.appsDir}/cloud_server/server/data/deployments.json`;

    let remoteList = [];
    if (fs.existsSync(remoteFile)) {
      try { remoteList = JSON.parse(fs.readFileSync(remoteFile, 'utf8')); } catch { remoteList = []; }
    } else if (fs.existsSync(fallbackFile)) {
      try { remoteList = JSON.parse(fs.readFileSync(fallbackFile, 'utf8')); } catch { remoteList = []; }
    } else if (sshManager.isConnected) {
      try {
        const script = `if [ -f ${shQuote(remoteFile)} ]; then cat ${shQuote(remoteFile)}; elif [ -f ${shQuote(fallbackFile)} ]; then cat ${shQuote(fallbackFile)}; else echo "[]"; fi`;
        const res = await sshManager.executeScript(script);
        try { remoteList = JSON.parse(res.stdout || '[]'); } catch { remoteList = []; }
      } catch (err) {
        console.warn('Could not read remote deployments:', err.message);
      }
    }
    if (!Array.isArray(remoteList)) remoteList = [];

    this.deployments = this._mergeByNewer(this.deployments, this._normalizeList(remoteList));
    try {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(this.deployments, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch (e) {
      // ignore
    }
    if (db.isConfigured()) {
      const snapshot = [...this.deployments];
      this._enqueueDbSave(() => db.saveDeployments(snapshot)).catch(() => {});
    }
    await this._pushToVps();
  }

  async _pushToVps() {
    const remoteFile = `${config.appsDir}/.uptrix-deployments.json`;
    const fallbackFile = `${config.appsDir}/cloud_server/server/data/deployments.json`;
    const jsonContent = JSON.stringify(this.deployments, null, 2);

    // If running on the VPS directly (local disk available)
    if (fs.existsSync(config.appsDir)) {
      try {
        fs.mkdirSync(config.appsDir, { recursive: true });
        fs.writeFileSync(remoteFile, jsonContent, 'utf8');
        const fallbackDir = path.dirname(fallbackFile);
        if (fs.existsSync(fallbackDir)) {
          fs.writeFileSync(fallbackFile, jsonContent, 'utf8');
        }
        return;
      } catch (e) {
        // fallback to SSH upload
      }
    }

    // If running remotely, upload via SFTP buffer upload, never inline into SSH exec
    // Skip SSH entirely while a deployment is in progress to avoid channel conflicts
    if (this._deploying || !sshManager.isConnected) return;
    try {
      const buf = Buffer.from(jsonContent, 'utf8');
      await sshManager.uploadBuffer(buf, remoteFile);
      await sshManager.executeScript(`
if [ -d ${shQuote(config.appsDir + '/cloud_server/server/data')} ]; then
  cp -f ${shQuote(remoteFile)} ${shQuote(fallbackFile)} 2>/dev/null || true
fi
`);
    } catch (e) {
      console.warn('Could not push deployments to VPS:', e.message);
    }
  }

  async getDeployments() {
    if (db.isConfigured() && !this._deploying && this.deployments.length === 0) {
      try {
        const fromDb = await db.getAllDeployments();
        if (Array.isArray(fromDb) && fromDb.length > 0) {
          this.deployments = fromDb;
        }
      } catch (e) {
        // keep current in-memory cache
      }
    }
    return this.deployments;
  }

  /**
   * Strips PM2 noise from log output:
   * - Removes "[TAILING]..." header lines
   * - Replaces "/home/.../.pm2/logs/...-error.log last N lines:" with clean section dividers
   * - Strips the "217|app_name | " prefix (or converts to "[app_name] " when combining all apps)
   * - Collapses excessive blank lines
   */
  _cleanPm2Output(raw, preserveAppPrefix = false) {
    return raw
      .split('\n')
      .filter(line => !line.startsWith('[TAILING]'))
      .map(line => {
        // Replace raw PM2 file header with clean divider
        const errMatch = line.match(/\/.+\.pm2\/logs\/(.+)-error\.log last \d+ lines:/);
        if (errMatch) return `═══ ${errMatch[1]} • stderr (error.log) ═══`;
        const outMatch = line.match(/\/.+\.pm2\/logs\/(.+)-out\.log last \d+ lines:/);
        if (outMatch) return `═══ ${outMatch[1]} • stdout (out.log) ═══`;

        // Strip or format PM2 process prefix "217|main_h | "
        const prefixMatch = line.match(/^\d+\|([^|\s]+)\s*\|\s?(.*)$/);
        if (prefixMatch) {
          return preserveAppPrefix ? `[${prefixMatch[1].trim()}] ${prefixMatch[2]}` : prefixMatch[2];
        }
        return line;
      })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async getRuntimeLogs(id, lines = 100) {
    const lineCount = Math.min(500, Math.max(10, parseInt(lines, 10) || 100));

    if (id === 'all') {
      if (sshManager.isConnected) {
        const out = await this._exec(`pm2 logs --lines ${lineCount} --nostream 2>&1 | tail -n ${lineCount * 2}`, { timeoutMs: 15000 });
        const output = (out.stdout || '') + (out.stderr ? `\n${out.stderr}` : '');
        return {
          id: 'all',
          name: 'All Applications',
          type: 'pm2',
          lines: lineCount,
          output: this._cleanPm2Output(output, true) || 'No PM2 logs found.'
        };
      }
      return {
        id: 'all',
        name: 'All Applications',
        type: 'pm2',
        lines: lineCount,
        output: 'VPS SSH not currently connected. Connect your VPS to stream live logs.'
      };
    }

    const dep = this.deployments.find((d) => d.id === id || d.name === id);
    if (!dep) throw new Error('Deployment not found');
    const safeName = sanitizeAppName(dep.name);

    if (sshManager.isConnected) {
      if (dep.type === 'Dockerfile') {
        const out = await this._exec(`docker logs --tail ${lineCount} ${shQuote(safeName)} 2>&1`, { timeoutMs: 15000 });
        const output = (out.stdout || '') + (out.stderr ? `\n${out.stderr}` : '');
        return {
          id: dep.id,
          name: dep.name,
          type: 'docker',
          lines: lineCount,
          output: output.trim() || 'No Docker container logs found.'
        };
      } else {
        const cmd = `pm2 logs ${shQuote(safeName)} --lines ${lineCount} --nostream 2>&1`;
        const out = await this._exec(cmd, { timeoutMs: 15000 });
        let output = (out.stdout || '') + (out.stderr ? `\n${out.stderr}` : '');
        output = this._cleanPm2Output(output);
        if (!output && dep.logs && dep.logs.length > 0) {
          output = `No runtime console output yet.\n--- Last Deployment Pipeline Logs ---\n${dep.logs.slice(-lineCount).join('\n')}`;
        }
        return {
          id: dep.id,
          name: dep.name,
          type: 'pm2',
          lines: lineCount,
          output: output || 'No PM2 logs found for this application.'
        };
      }
    }

    if (dep.logs && dep.logs.length > 0) {
      return {
        id: dep.id,
        name: dep.name,
        type: dep.type || 'pm2',
        lines: lineCount,
        output: `[Notice: VPS SSH not currently connected. Showing saved deployment history]\n\n${dep.logs.join('\n')}`
      };
    }

    return {
      id: dep.id,
      name: dep.name,
      type: dep.type || 'pm2',
      lines: lineCount,
      output: 'No logs available. Connect to VPS via SSH to stream live logs.'
    };
  }

  _get(id) {
    const dep = this.deployments.find((d) => d.id === id);
    if (!dep) throw new Error('Deployment not found');
    return dep;
  }

  _logger(dep, onLog) {
    return (msg) => {
      for (const part of String(msg).split('\n')) {
        if (!part.trim()) continue;
        const line = `[${formatLogTime()}] ${maskSecrets(part)}`;
        dep.logs.push(line);
        if (dep.logs.length > MAX_LOG_LINES) dep.logs.splice(0, dep.logs.length - MAX_LOG_LINES);
        if (onLog) onLog(line);
        this.emit(`log:${dep.id}`, line);
      }
      this._save();
    };
  }

  // ---------------------------------------------------------------- remote execution helpers
  /** Run a script on the VPS inside `cwd` with the given env. Nothing is interpolated into the SSH line. */
  async _exec(script, { cwd, env = {}, sudo = false, timeoutMs = STEP_TIMEOUT_MS, _retried = false } = {}) {
    const exports = Object.entries(env).map(([k, v]) => `export ${k}=${shQuote(v)}`).join('\n');
    const cd = cwd ? `cd ${shQuote(cwd)} || { echo "Directory not found: ${cwd}" >&2; exit 97; }\n` : '';
    const full = `${PRELUDE}${exports}\n${cd}${script}\n`;
    try {
      return sudo
        ? await sshManager.executeSudoScript(full, { timeoutMs })
        : await sshManager.executeScript(full, { timeoutMs });
    } catch (err) {
      // On a transient SSH error, wait for reconnect and retry once
      if (!_retried && sshManager.isConnectionError(err)) {
        console.warn(`[Deploy] SSH exec failed (${err.message}), waiting for reconnect to retry...`);
        try {
          await sshManager.waitForReconnect(20000);
          return this._exec(script, { cwd, env, sudo, timeoutMs, _retried: true });
        } catch (reconnectErr) {
          throw new Error(`SSH connection lost and could not recover: ${reconnectErr.message}`);
        }
      }
      throw err;
    }
  }

  /** Run one pipeline step. Any non-zero exit code aborts the deployment with the real error text. */
  async _step(log, label, script, opts = {}) {
    const { showOutput = 6, ...execOpts } = opts;
    log(`▶ ${label}`);
    const res = await this._exec(script, execOpts);
    if (res.code !== 0) {
      throw new StepError(label, res.code, tail(`${res.stdout}\n${res.stderr}`.trim(), 30));
    }
    const out = tail(res.stdout, showOutput);
    if (out && showOutput > 0) log(out);
    return res;
  }

  // ---------------------------------------------------------------- deploy
  /**
   * Validates the request, registers the deployment and runs the pipeline in the background.
   * Returns immediately with status "deploying"; the UI polls /api/deployments for live logs.
   */
  async triggerDeploy(rawConfig, onLog) {
    const cfg = validateDeployConfig(rawConfig || {}, {
      sshUser: sshManager.config?.username || '',
      uploadLimitMb: config.uploadLimitMb
    });

    const existing = this.deployments.find((d) => d.name === cfg.name);
    if (existing?.status === 'deploying') {
      throw new ValidationError(`"${cfg.name}" is already being deployed. Wait for it to finish.`);
    }
    if (existing) this.deployments.splice(this.deployments.indexOf(existing), 1);

    const deployId = `dep-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const appDir = cfg.deployPath || `${config.appsDir}/${cfg.name}`;
    const workDir = cfg.subDir ? `${appDir}/${cfg.subDir}` : appDir;
    const sourceType = cfg.sourceType === 'zip' ? 'zip' : (cfg.repoUrl ? 'git' : 'starter');

    const deployment = {
      id: deployId,
      name: cfg.name,
      deployPath: appDir,
      workDir,
      subDir: cfg.subDir,
      sourceType,
      repoUrl: stripUrlCredentials(cfg.repoUrl), // never keep access tokens in memory/state/API output
      branch: cfg.branch,
      type: cfg.type,
      port: cfg.port,
      domain: cfg.domain,
      buildCommand: cfg.buildCommand,
      startCommand: cfg.startCommand,
      status: 'deploying',
      error: '',
      lastDeployed: new Date().toISOString(),
      logs: []
    };
    this.deployments.unshift(deployment);
    this._activeDeployIds.add(deployment.id);
    this._save();

    // fire and forget - every error is captured inside _runPipeline
    this._runPipeline(deployment, { ...cfg, sourceType, workDir, appDir }, { redeploy: false }, onLog);
    return deployment;
  }

  async redeploy(id, onLog) {
    const dep = this._get(id);
    if (dep.status === 'deploying') throw new ValidationError('This app is already being deployed.');
    dep.status = 'deploying';
    dep.error = '';
    dep.lastDeployed = new Date().toISOString();
    this._activeDeployIds.add(dep.id);

    const cfg = {
      name: dep.name,
      type: dep.type,
      port: dep.port,
      sourceType: dep.sourceType,
      repoUrl: dep.repoUrl,
      branch: dep.branch,
      domain: dep.domain,
      subDir: dep.subDir || '',
      buildCommand: dep.buildCommand || '',
      startCommand: dep.startCommand || '',
      envVars: '',            // keep the existing .env on the server untouched
      zipBase64: '',
      appDir: dep.deployPath || `${config.appsDir}/${dep.name}`,
      workDir: dep.workDir || dep.deployPath
    };
    this._runPipeline(dep, cfg, { redeploy: true }, onLog);
    return dep;
  }

  async _runPipeline(dep, cfg, { redeploy }, onLog) {
    const log = this._logger(dep, onLog);
    const startedAt = Date.now();
    this._activeDeployIds.add(dep.id);
    log(`🚀 ${redeploy ? 'Redeploying' : 'Starting deployment of'} ${dep.name} (${dep.type})`);
    log(`📂 Target directory: ${cfg.appDir}${cfg.subDir ? `  •  working directory: ${cfg.workDir}` : ''}`);
    if (cfg.domain) log(`🌐 Domain: ${cfg.domain} → port ${cfg.port}`);

    try {
      if (!sshManager.isConnected) {
        if (sshManager.wasConnected) {
          // Wait a bit — the connection might come back
          try {
            log('⏳ SSH connection is down, waiting for it to recover...');
            await sshManager.waitForReconnect(15000);
          } catch {
            throw new Error('The SSH connection to your VPS was lost and could not be re-established. Try again in a few seconds.');
          }
        } else {
          await this._simulate(log);
          return;  // simulation mode, skip the rest
        }
      }
      await this._deployToVps(log, dep, cfg, { redeploy });
      dep.status = 'healthy';
      dep.error = '';
      log(`🎉 ${dep.name} is HEALTHY and listening on port ${dep.port} (${((Date.now() - startedAt) / 1000).toFixed(1)}s)`);
    } catch (err) {
      dep.status = 'failed';
      dep.error = maskSecrets(err.message || String(err));
      log(`❌ Deployment failed — ${dep.error}`);
      if (err.hint) log(`💡 ${err.hint}`);
    } finally {
      dep.lastDeployed = new Date().toISOString();
      await this.flushAsync();
      this._activeDeployIds.delete(dep.id);
    }
  }

  /** Demo mode only (never connected to a real VPS): clearly labelled so it cannot be mistaken for a real deploy. */
  async _simulate(log) {
    log('🧪 DEMO MODE — no VPS is connected, so nothing is really deployed. Connect a VPS to deploy for real.');
    await new Promise((r) => setTimeout(r, 800));
  }

  async _deployToVps(log, dep, cfg, { redeploy }) {
    const { appDir, workDir, type, port, subDir } = cfg;
    const name = dep.name;
    const sshUser = sshManager.config.username || 'root';
    const needsNode = type === 'Node.js' || type === 'Static' || dep.sourceType === 'starter';
    const env = { APP_NAME: name, PORT: String(port) };

    // ---- 0. preflight: tools we need must exist, otherwise fail with a clear message -------------
    const tools = ['bash'];
    if (dep.sourceType === 'git') tools.push('git');
    if (dep.sourceType === 'zip' && cfg.zipBase64) tools.push(/\.(tar\.gz|tgz)$/i.test(cfg.zipFileName || '') ? 'tar' : 'unzip');
    if (needsNode) tools.push('node', 'npm');
    if (type === 'Python') tools.push('python3');
    if (type === 'Dockerfile') tools.push('docker');
    const pre = await this._exec(`m=""; for t in ${tools.join(' ')}; do command -v "$t" >/dev/null 2>&1 || m="$m $t"; done
echo "MISSING:$m"; echo "NODE:$(node -v 2>/dev/null)"; echo "PM2:$(command -v pm2 >/dev/null 2>&1 && echo yes || echo no)"`, { timeoutMs: 60000 });
    const missing = (pre.stdout.match(/MISSING:(.*)/)?.[1] || '').trim();
    if (missing) {
      const err = new StepError('Preflight check', undefined, `These tools are not installed on the VPS: ${missing}`);
      err.hint = 'Install them, e.g.  sudo apt-get install -y git unzip curl   •   Node.js: https://github.com/nvm-sh/nvm  (or NodeSource)';
      throw err;
    }
    const nodeVersion = pre.stdout.match(/NODE:(v[\d.]+)/)?.[1];
    log(`✅ Preflight OK${nodeVersion ? ` (node ${nodeVersion})` : ''}`);

    if (!/PM2:yes/.test(pre.stdout) && type !== 'Dockerfile') {
      log('📦 pm2 is not installed — installing it globally...');
      let r = await this._exec('npm install -g pm2 2>&1 | tail -n 3', { timeoutMs: 5 * 60 * 1000 });
      if (r.code !== 0 || /EACCES/.test(r.stdout)) {
        r = await this._exec('npm install -g pm2 2>&1 | tail -n 3', { sudo: true, timeoutMs: 5 * 60 * 1000 });
      }
      const chk = await this._exec('command -v pm2');
      if (chk.code !== 0) {
        const err = new StepError('Installing pm2', r.code, tail(`${r.stdout}\n${r.stderr}`));
        err.hint = 'Install it manually on the VPS:  sudo npm install -g pm2';
        throw err;
      }
    }

    // ---- 1. application directory ------------------------------------------------------------------
    if (!/^[a-z_][a-z0-9_-]{0,31}$/i.test(sshUser)) throw new Error('Unsupported SSH username for deployments.');
    const dirCheck = await this._exec(`mkdir -p ${shQuote(appDir)} 2>/dev/null && [ -w ${shQuote(appDir)} ]`);
    if (dirCheck.code !== 0) {
      await this._step(log, `Creating ${appDir}`, `mkdir -p ${shQuote(appDir)} && chown ${sshUser}:${sshUser} ${shQuote(appDir)}`, { sudo: true, showOutput: 0 });
    }

    // ---- 2. get the source code ----------------------------------------------------------------------
    if (dep.sourceType === 'zip') {
      if (cfg.zipBase64) await this._uploadArchive(log, cfg, dep);
      else log('ℹ️ Re-using the files already uploaded to the server (upload a new archive to change the code).');
    } else if (dep.sourceType === 'git') {
      await this._fetchGit(log, cfg, { redeploy });
    } else if (!redeploy) {
      await this._writeStarter(log, cfg, dep);
    }

    const wdCheck = await this._exec(`[ -d ${shQuote(workDir)} ]`);
    if (wdCheck.code !== 0) {
      const err = new StepError('Locating project', undefined, `Folder "${subDir || '.'}" does not exist after fetching the code.`);
      err.hint = subDir
        ? 'Check the Subdirectory field (case-sensitive), e.g. "server" or "client".'
        : 'If your repository contains several apps (server/ and client/), set the Subdirectory field.';
      throw err;
    }

    // ---- 3. environment file ---------------------------------------------------------------------------
    if (cfg.envVars && cfg.envVars.trim()) {
      const b64 = Buffer.from(cfg.envVars.trim() + '\n', 'utf8').toString('base64');
      await this._step(log, 'Writing .env', `umask 077; printf %s ${shQuote(b64)} | base64 -d > .env`, { cwd: workDir, showOutput: 0 });
    } else if (subDir) {
      const r = await this._exec(`if [ -f .env ]; then echo KEEP; elif [ -f ${shQuote(appDir + '/.env')} ]; then cp ${shQuote(appDir + '/.env')} .env && echo COPIED; else echo NONE; fi`, { cwd: workDir });
      const state = r.stdout.trim().split('\n').pop();
      log(state === 'KEEP' ? 'ℹ️ Existing .env kept.' : state === 'COPIED' ? 'ℹ️ Copied root .env into the working folder.' : 'ℹ️ No .env file found (add one in Environment Variables or the File Manager if your app needs it).');
    }

    // ---- 4. dependencies + build -----------------------------------------------------------------------
    let buildCommand = cfg.buildCommand;
    if (DEFAULT_BUILD.test(buildCommand)) buildCommand = 'npm install && npm run build --if-present';
    const buildInstalls = INSTALL_INCLUDED.test(buildCommand);

    if (type === 'Python') {
      await this._step(
        log, 'Creating Python virtualenv & installing requirements',
        `python3 -m venv .venv && if [ -f requirements.txt ]; then ./.venv/bin/pip install --disable-pip-version-check -r requirements.txt; fi`,
        { cwd: workDir, showOutput: 3 }
      );
      if (buildCommand && !DEFAULT_PY_BUILD.test(buildCommand)) {
        await this._step(log, `Build: ${buildCommand}`, `export PATH="$PWD/.venv/bin:$PATH"\n${buildCommand}`, { cwd: workDir, env });
      }
    } else if (needsNode) {
      const hasPkg = (await this._exec('[ -f package.json ]', { cwd: workDir })).code === 0;
      if (hasPkg && !buildInstalls) {
        await this._step(
          log, 'Installing dependencies (npm)',
          'if [ -f package-lock.json ]; then npm ci || npm install; else npm install; fi',
          { cwd: workDir, showOutput: 4 }
        );
      } else if (!hasPkg) {
        log('ℹ️ No package.json found — treating this as a plain static site / skipping npm install.');
      }
      if (buildCommand && (hasPkg || !buildInstalls)) {
        await this._step(log, `Build: ${buildCommand}`, buildCommand, { cwd: workDir, env, showOutput: 8 });
      }
    } else if (buildCommand) {
      await this._step(log, `Build: ${buildCommand}`, buildCommand, { cwd: workDir, env, showOutput: 8 });
    }

    // ---- 5. start the process ---------------------------------------------------------------------------
    let startCmd = (cfg.startCommand || '').trim();
    const q = shQuote(name);

    if (type === 'Static') {
      // For Static apps, built production files (dist/build) MUST be served via PM2's static server.
      // If user typed 'npm run dev', 'npm start' or left it blank, auto-detect the static folder.
      if (!startCmd || !startCmd.startsWith('pm2 serve')) {
        if (startCmd) {
          log(`ℹ️ Static app: serving built files on port ${port} via PM2 (ignoring dev command: "${startCmd}").`);
        }
        startCmd = await this._autoStartCommand(log, cfg, dep, workDir);
      }
    } else if (!startCmd) {
      startCmd = await this._autoStartCommand(log, cfg, dep, workDir);
    } else if (type !== 'Dockerfile' && !startCmd.startsWith('pm2 ')) {
      // If user supplied a raw command for Node/Python/etc., wrap it in PM2 so it doesn't block SSH
      if (startCmd.startsWith('npm start')) {
        startCmd = `pm2 start npm --name ${q} -- start`;
      } else if (startCmd.startsWith('npm run ')) {
        const script = startCmd.replace(/^npm run\s+/, '').trim();
        startCmd = `pm2 start npm --name ${q} -- run ${script}`;
      } else if (startCmd.startsWith('node ')) {
        const file = startCmd.replace(/^node\s+/, '').trim();
        startCmd = `pm2 start ${shQuote(file)} --name ${q}`;
      } else {
        startCmd = `pm2 start "${startCmd}" --name ${q}`;
      }
    }

    log(`▶ Starting on port ${port}`);
    // Free target port if an orphaned process is holding it
    await this._exec(`fuser -k ${port}/tcp >/dev/null 2>&1 || true`);
    const startRes = await this._exec(
      `pm2 delete ${q} >/dev/null 2>&1 || true\n${startCmd}`,
      { cwd: workDir, env, timeoutMs: 3 * 60 * 1000 }
    );
    if (startRes.code !== 0) {
      throw new StepError(`Start command (${startCmd})`, startRes.code, tail(`${startRes.stdout}\n${startRes.stderr}`, 20));
    }
    if (type !== 'Dockerfile') await this._exec('pm2 save >/dev/null 2>&1 || true');

    // ---- 6. health check: the port must really accept connections ------------------------------------
    await this._waitForPort(log, name, port, type);

    // ---- 7. nginx reverse proxy -------------------------------------------------------------------------
    if (cfg.domain) await this._configureNginx(log, name, cfg.domain, port);
  }

  async _uploadArchive(log, cfg, dep) {
    const buffer = Buffer.from(cfg.zipBase64, 'base64');
    const isTar = /\.(tar\.gz|tgz)$/i.test(cfg.zipFileName || '');
    const remoteArchive = `/tmp/uptrix-${dep.id}${isTar ? '.tar.gz' : '.zip'}`;
    log(`📦 Uploading ${cfg.zipFileName || 'archive'} (${(buffer.length / (1024 * 1024)).toFixed(2)} MB) via SFTP...`);
    await sshManager.uploadBuffer(buffer, remoteArchive);

    const extract = isTar
      ? `tar -xzf "$ARCHIVE" -C "$STAGE" --exclude=node_modules --exclude=.git --exclude=.env --exclude=__MACOSX`
      : `unzip -o -q -d "$STAGE" "$ARCHIVE" -x '*/node_modules/*' 'node_modules/*' '*/.git/*' '.git/*' '*/.env' '.env' '__MACOSX/*'`;
    await this._step(log, 'Extracting archive (node_modules, .git and .env are skipped)', `
STAGE="$(mktemp -d /tmp/uptrix-stage-XXXXXX)"
ARCHIVE=${shQuote(remoteArchive)}
trap 'rm -rf "$STAGE" "$ARCHIVE"' EXIT
${extract} || [ $? -eq 1 ]
COUNT="$(ls -A "$STAGE" | wc -l)"
if [ "$COUNT" -eq 0 ]; then echo "The archive is empty." >&2; exit 1; fi
SRC="$STAGE"
if [ "$COUNT" -eq 1 ] && [ -d "$STAGE/$(ls -A "$STAGE")" ]; then SRC="$STAGE/$(ls -A "$STAGE")"; fi
cp -a "$SRC"/. ${shQuote(cfg.appDir)}/
echo "Extracted $(find "$SRC" -type f | wc -l) files"
`, { showOutput: 2 });
  }

  async _fetchGit(log, cfg, { redeploy }) {
    const url = cfg.repoUrl || '';
    const authHint = 'Private repository? Paste a GitHub Personal Access Token (repo scope) into the token field, or use an SSH deploy key (git@github.com:user/repo.git).';
    const env = { GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: 'ssh -o StrictHostKeyChecking=accept-new -o BatchMode=yes' };
    const branch = shQuote(cfg.branch);

    try {
      if (redeploy) {
        await this._step(log, `Pulling latest code (${cfg.branch})`,
          `set -e
[ -d .git ] || { echo "No git repository found in ${cfg.appDir}. Deploy again from the Git source." >&2; exit 1; }
${url ? `git remote set-url origin ${shQuote(url)} 2>/dev/null || true` : ''}
git fetch --depth 1 origin ${branch} && git reset --hard FETCH_HEAD && git log -1 --format='Now at %h  %s'`,
          { cwd: cfg.appDir, env, showOutput: 2 });
        return;
      }

      log(`📥 Fetching ${stripUrlCredentials(url)} (branch ${cfg.branch})`);
      await this._step(log, 'Cloning / updating repository', `
set -e
if [ -d .git ]; then
  git remote set-url origin ${shQuote(url)}
  git fetch --depth 1 origin ${branch} && git reset --hard FETCH_HEAD
else
  STAGE="$(mktemp -d /tmp/uptrix-clone-XXXXXX)"
  trap 'rm -rf "$STAGE"' EXIT
  git clone --depth 1 -b ${branch} ${shQuote(url)} "$STAGE/repo"
  cp -a "$STAGE/repo"/. .
fi
git log -1 --format='At %h  %s'
`, { cwd: cfg.appDir, env, showOutput: 2 });
    } catch (err) {
      if (/Authentication failed|could not read Username|Permission denied|Repository not found|403|publickey/i.test(err.message)) {
        err.hint = authHint;
      } else if (/Remote branch .* not found|couldn't find remote ref/i.test(err.message)) {
        err.hint = `Branch "${cfg.branch}" does not exist in that repository. Check the Branch field (many repos use "master").`;
      }
      throw err;
    }
  }

  async _writeStarter(log, cfg, dep) {
    log('⚡ No source provided — creating the instant Express starter app...');
    const starterCode = `import express from 'express';
const app = express();
const PORT = process.env.PORT || ${cfg.port};
app.get('/', (req, res) => res.json({
  app: ${JSON.stringify(dep.name)},
  status: 'online',
  domain: ${JSON.stringify(cfg.domain || 'none')},
  time: new Date().toISOString()
}));
app.listen(PORT, '0.0.0.0', () => console.log('Listening on port ' + PORT));
`;
    const pkgJson = JSON.stringify({
      name: dep.name, version: '1.0.0', type: 'module', main: 'index.js',
      scripts: { start: 'node index.js' }, dependencies: { express: '^4.19.2' }
    }, null, 2);
    const b64Code = Buffer.from(starterCode).toString('base64');
    const b64Pkg = Buffer.from(pkgJson).toString('base64');
    await this._step(log, 'Installing starter app',
      `printf %s ${shQuote(b64Code)} | base64 -d > index.js && printf %s ${shQuote(b64Pkg)} | base64 -d > package.json && npm install --no-audit --no-fund`,
      { cwd: cfg.appDir, showOutput: 2 });
  }

  /** Work out how to start the app when the user left "Start Command" empty. */
  async _autoStartCommand(log, cfg, dep, workDir) {
    const { type, port } = cfg;
    const q = shQuote(dep.name);
    const det = await this._exec(`
node -e 'try{const p=require("./package.json");console.log("PKG:"+JSON.stringify({scripts:p.scripts||{},main:p.main||""}))}catch(e){}' 2>/dev/null
for d in dist build out public; do [ -f "$d/index.html" ] && { echo "STATICDIR:$d"; break; }; done
for d in dist build out; do [ -d "$d" ] && { echo "STATICDIR_FALLBACK:$d"; break; }; done
[ -f index.html ] && echo "ROOTHTML:1"
for f in server.js index.js app.js main.js; do [ -f "$f" ] && { echo "ENTRY:$f"; break; }; done
for f in main.py app.py server.py; do [ -f "$f" ] && { echo "PYENTRY:$f"; break; }; done
true`, { cwd: workDir });
    const out = det.stdout;
    let pkg = { scripts: {}, main: '' };
    try { pkg = JSON.parse(out.match(/PKG:(.*)/)?.[1] || '{}'); pkg.scripts = pkg.scripts || {}; } catch { /* no package.json */ }
    const staticDir = out.match(/STATICDIR:(\S+)/)?.[1] || out.match(/STATICDIR_FALLBACK:(\S+)/)?.[1];
    const rootHtml = /ROOTHTML:1/.test(out);
    const entry = out.match(/ENTRY:(\S+)/)?.[1];
    const pyEntry = out.match(/PYENTRY:(\S+)/)?.[1];

    const serve = (dir) => `pm2 serve ${shQuote(dir)} ${port} --name ${q} --spa`;
    let cmd = '';
    let why = '';

    if (type === 'Python') {
      if (pyEntry) { cmd = `pm2 start ${shQuote(pyEntry)} --interpreter ./.venv/bin/python --name ${q}`; why = `Python entry ${pyEntry}`; }
    } else if (type === 'Static') {
      if (staticDir) { cmd = serve(staticDir); why = `static files from ${staticDir}/`; }
      else if (rootHtml) { cmd = serve('.'); why = 'static files from the project root'; }
      else if (pkg.scripts.start) { cmd = `pm2 start npm --name ${q} -- start`; why = 'npm start'; }
    } else if (type === 'Node.js') {
      if (pkg.scripts.start) { cmd = `pm2 start npm --name ${q} -- start`; why = 'npm start'; }
      else if (pkg.main && (await this._exec(`[ -f ${shQuote(pkg.main)} ]`, { cwd: workDir })).code === 0) { cmd = `pm2 start ${shQuote(pkg.main)} --name ${q}`; why = `package.json "main" (${pkg.main})`; }
      else if (entry) { cmd = `pm2 start ${shQuote(entry)} --name ${q}`; why = `entry file ${entry}`; }
      else if (staticDir) { cmd = serve(staticDir); why = `built frontend in ${staticDir}/ (served as static files)`; }
    } else if (type === 'Dockerfile') {
      throw new StepError('Choosing start command', undefined, 'Dockerfile deployments need a Start Command, e.g.  docker rm -f "$APP_NAME"; docker run -d --name "$APP_NAME" -p "$PORT:3000" app');
    }

    if (!cmd) {
      const err = new StepError('Choosing start command', undefined, 'Could not detect how to start this project (no "start" script, entry file or built index.html).');
      err.hint = 'Set the Start Command field, set the Subdirectory (e.g. "server" or "client"), or make sure the Build Command produces a dist/ folder.';
      throw err;
    }
    log(`🔎 Auto-detected start: ${why}`);
    return cmd;
  }

  async _waitForPort(log, name, port, type) {
    log(`🩺 Health check: waiting for port ${port} (up to ${HEALTH_WAIT_SECONDS}s)...`);
    const res = await this._exec(
      `for i in $(seq 1 ${HEALTH_WAIT_SECONDS}); do (exec 3<>/dev/tcp/127.0.0.1/${port}) 2>/dev/null && { echo UP; exit 0; }; sleep 1; done; echo DOWN; exit 1`,
      { timeoutMs: (HEALTH_WAIT_SECONDS + 15) * 1000 }
    );
    if (res.code === 0) return;

    let details = '';
    if (type !== 'Dockerfile') {
      const logs = await this._exec(`pm2 logs ${shQuote(name)} --lines 40 --nostream 2>&1 | tail -n 40`, { timeoutMs: 20000 });
      details = tail(logs.stdout, 40);
    }
    const err = new StepError('Health check', undefined,
      `Nothing is listening on port ${port} after ${HEALTH_WAIT_SECONDS}s.${details ? `\n--- app output ---\n${details}` : ''}`);
    err.hint = `Make sure the app reads the PORT environment variable (we pass PORT=${port}) and listens on 0.0.0.0 or 127.0.0.1. Check the .env file and the app output above.`;
    throw err;
  }

  async _configureNginx(log, name, domain, port) {
    if (!domain) return;
    const domains = String(domain).split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (domains.length === 0) return;

    log(`🛡️ Configuring nginx & SSL for ${domains.join(', ')} → port ${port}...`);
    try {
      const res = await sslManager.mapDomainToPort({ appName: name, port, domains, enableSsl: true });
      if (res.hasSsl) {
        log(`🔒 Nginx routing HTTPS (SSL active) for ${domains.map((d) => `https://${d}`).join(', ')} → localhost:${port}.`);
      } else {
        log(`✅ Nginx routing HTTP for ${domains.map((d) => `http://${d}`).join(', ')} → localhost:${port}.`);
      }
    } catch (err) {
      log(`⚠️ Nginx/SSL notice: ${err.message}`);
    }
  }

  // ---------------------------------------------------------------- lifecycle actions
  _requireLiveOrDemo() {
    if (sshManager.isConnected) return true;
    if (sshManager.wasConnected) throw new Error('The SSH connection to your VPS was lost. Wait a few seconds for the automatic reconnect and try again.');
    return false; // demo mode
  }

  async stopDeployment(id) {
    const dep = this._get(id);
    if (this._requireLiveOrDemo()) {
      const r = await this._exec(`pm2 stop ${shQuote(dep.name)}`, { timeoutMs: 60000 });
      if (r.code !== 0) throw new Error(tail(r.stderr || r.stdout) || 'pm2 stop failed');
    }
    dep.status = 'stopped';
    this._logger(dep)('⏹️ Application stopped.');
    await this.flushAsync();
    return dep;
  }

  async restartDeployment(id) {
    const dep = this._get(id);
    const log = this._logger(dep);
    if (this._requireLiveOrDemo()) {
      const r = await this._exec(`pm2 restart ${shQuote(dep.name)} --update-env`, { timeoutMs: 60000, env: { PORT: String(dep.port), APP_NAME: dep.name } });
      if (r.code !== 0) {
        dep.status = 'failed';
        dep.error = tail(r.stderr || r.stdout) || 'pm2 restart failed';
        log(`❌ Restart failed: ${dep.error}`);
        await this.flushAsync();
        throw new Error(dep.error);
      }
      try {
        await this._waitForPort(log, dep.name, dep.port, dep.type);
      } catch (err) {
        dep.status = 'failed';
        dep.error = err.message;
        log(`❌ ${err.message}`);
        await this.flushAsync();
        return dep;
      }
    }
    dep.status = 'healthy';
    dep.error = '';
    log('🔄 Application restarted.');
    await this.flushAsync();
    return dep;
  }

  async deleteDeployment(id) {
    const dep = this._get(id);
    if (this._requireLiveOrDemo()) {
      const n = shQuote(dep.name);
      await this._exec(`pm2 delete ${n} >/dev/null 2>&1; pm2 save >/dev/null 2>&1; true`, { timeoutMs: 60000 });
      await this._exec(
        `rm -f ${shQuote(`/etc/nginx/sites-enabled/${dep.name}`)} ${shQuote(`/etc/nginx/sites-available/${dep.name}`)}; command -v nginx >/dev/null 2>&1 && nginx -t >/dev/null 2>&1 && (systemctl reload nginx || nginx -s reload) ; true`,
        { sudo: true, timeoutMs: 60000 }
      );
    }
    this.deployments.splice(this.deployments.indexOf(dep), 1);
    this._save();
    if (db.isConfigured()) {
      await db.deleteDeployment(id).catch(() => {});
    }
    return { success: true };
  }

  // ---------------------------------------------------------------- File-manager helpers
  findDeploymentByPath(targetPath) {
    if (!targetPath) return null;
    const clean = targetPath.replace(/\/+$/, '').toLowerCase();
    return this.deployments.find((dep) => {
      const depPath = (dep.deployPath || `${config.appsDir}/${dep.name}`).replace(/\/+$/, '').toLowerCase();
      return clean === depPath || clean.startsWith(depPath + '/');
    }) || null;
  }

  async restartOrRedeployByPath(targetPath, action = 'restart') {
    const matched = this.findDeploymentByPath(targetPath);
    if (matched) {
      if (action === 'redeploy') {
        const res = await this.redeploy(matched.id);
        return { success: true, deployment: res, message: `Redeploying application "${matched.name}"` };
      }
      const res = await this.restartDeployment(matched.id);
      return { success: true, deployment: res, message: `Restarted application "${matched.name}"` };
    }

    // Not a tracked deployment: try a pm2 app named after the folder - but never "restart all".
    if (sshManager.isConnected) {
      const parts = String(targetPath || '').split('/').filter(Boolean);
      const folder = parts.pop() || '';
      const parent = parts.pop() || '';
      const candidate = ['backend', 'frontend', 'server', 'client'].includes(folder) ? parent : folder;
      if (/^[A-Za-z0-9_-]{1,48}$/.test(candidate)) {
        const res = await this._exec(`pm2 restart ${shQuote(candidate)}`, { timeoutMs: 60000 });
        if (res.code === 0) return { success: true, message: `PM2 process "${candidate}" restarted`, stdout: res.stdout };
      }
      throw new Error('No tracked deployment or pm2 process matches this folder, so nothing was restarted.');
    }

    return { success: true, message: 'Restart triggered successfully' };
  }
}

export const deployManager = new DeployManager();
