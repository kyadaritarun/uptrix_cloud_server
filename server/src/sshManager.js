import { Client } from 'ssh2';

/** Quote a value so it is always ONE literal argument for a POSIX shell. */
export function shQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

/** Normalise a user-supplied remote path: must be absolute, no NUL/newline, no `..` escapes. */
export function cleanRemotePath(input) {
  const raw = String(input ?? '').trim();
  if (!raw || /[\0\r\n]/.test(raw)) throw new Error('Invalid path');
  if (!raw.startsWith('/')) throw new Error('Path must be absolute (start with /)');
  const normalized = raw.replace(/\/+/g, '/').split('/').reduce((acc, seg) => {
    if (seg === '' || seg === '.') return acc;
    if (seg === '..') { acc.pop(); return acc; }
    acc.push(seg);
    return acc;
  }, []);
  return '/' + normalized.join('/');
}

const b64 = (text) => Buffer.from(String(text), 'utf8').toString('base64');

class SSHManager {
  constructor() {
    this.conn = null;
    this.config = null;
    this.isConnected = false;
    this.isConnecting = false;
    this.lastError = null;
    this.wasConnected = false;      // true once a live SSH session was established (until explicit disconnect)
    this.intentionalClose = false;
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
    this.osInfo = {
      hostname: 'Unconnected',
      distro: 'Linux',
      kernel: '',
      uptime: '',
      cpuCores: 1
    };
  }

  async connect(config) {
    if (this.isConnected && this.conn) {
      try {
        this.conn.end();
      } catch (e) {
        // ignore
      }
      this.isConnected = false;
    }

    this.config = {
      host: config.host,
      port: parseInt(config.port || 22, 10),
      username: config.username || 'root',
      password: config.password || undefined,
      privateKey: config.privateKey || undefined,
      readyTimeout: 15000,
      keepaliveInterval: 10000
    };

    this.isConnecting = true;
    this.lastError = null;
    this.intentionalClose = false;
    clearTimeout(this.reconnectTimer);

    return new Promise((resolve, reject) => {
      const conn = new Client();

      conn.on('ready', async () => {
        this.conn = conn;
        this.isConnected = true;
        this.isConnecting = false;
        this.wasConnected = true;
        this.reconnectAttempts = 0;
        
        try {
          // Probe basic host info
          const uname = await this.executeCommand('uname -a && cat /etc/os-release | grep PRETTY_NAME && nproc && hostname');
          if (uname.stdout) {
            const lines = uname.stdout.trim().split('\n');
            const hostname = lines[lines.length - 1] || 'Ubuntu-VPS';
            const cores = parseInt(lines[lines.length - 2], 10) || 2;
            const distroLine = lines.find(l => l.includes('PRETTY_NAME=')) || '';
            const distro = distroLine.replace('PRETTY_NAME=', '').replace(/"/g, '') || 'Ubuntu Server';
            
            this.osInfo = {
              hostname,
              distro,
              kernel: lines[0] || '',
              uptime: 'Active',
              cpuCores: cores
            };
          }
        } catch (err) {
          console.error('Error fetching OS probe:', err);
        }

        resolve({ success: true, osInfo: this.osInfo });
      });

      conn.on('error', (err) => {
        this.isConnected = false;
        this.isConnecting = false;
        this.lastError = err.message;
        reject(err);
      });

      conn.on('end', () => {
        this.isConnected = false;
      });

      conn.on('close', () => {
        const wasUp = this.isConnected || this.conn === conn;
        this.isConnected = false;
        if (wasUp && this.conn === conn) this.scheduleReconnect();
      });

      try {
        conn.connect(this.config);
      } catch (err) {
        this.isConnecting = false;
        this.lastError = err.message;
        reject(err);
      }
    });
  }

  /** Re-establish a dropped session (exponential back-off, max 8 attempts). */
  scheduleReconnect() {
    if (this.intentionalClose || !this.config || this.reconnectAttempts >= 8) return;
    const delay = Math.min(30000, 1000 * 2 ** this.reconnectAttempts);
    this.reconnectAttempts += 1;
    console.warn(`SSH session lost. Reconnecting in ${delay / 1000}s (attempt ${this.reconnectAttempts}/8)...`);
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(async () => {
      if (this.intentionalClose || this.isConnected) return;
      try {
        await this.connect({ ...this.config });
        console.log('SSH session re-established.');
      } catch (err) {
        console.warn('SSH reconnect failed:', err.message);
        this.scheduleReconnect();
      }
    }, delay);
    this.reconnectTimer.unref?.();
  }

  disconnect() {
    this.intentionalClose = true;
    this.wasConnected = false;
    clearTimeout(this.reconnectTimer);
    if (this.conn) {
      try {
        this.conn.end();
      } catch (e) {
        // ignore
      }
    }
    this.conn = null;
    this.isConnected = false;
    this.isConnecting = false;
  }

  executeCommand(command, { timeoutMs = 0 } = {}) {
    if (!this.isConnected || !this.conn) {
      return Promise.reject(new Error('VPS is not connected'));
    }

    return new Promise((resolve, reject) => {
      this.conn.exec(command, (err, stream) => {
        if (err) {
          if (/channel open failure|no more sessions/i.test(err.message)) {
            console.warn('[SSH] Channel open failure - recycling connection');
            this.reconnect();
          }
          return reject(err);
        }

        let stdout = '';
        let stderr = '';
        let settled = false;
        let timer = null;

        const finish = (result) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(result);
        };

        if (timeoutMs > 0) {
          timer = setTimeout(() => {
            try { stream.close(); } catch (e) { /* ignore */ }
            finish({ code: 124, signal: null, stdout, stderr: `${stderr}\nCommand timed out after ${Math.round(timeoutMs / 1000)}s` });
          }, timeoutMs);
        }

        stream.on('close', (code, signal) => {
          finish({ code, signal, stdout, stderr });
        });

        stream.on('data', (data) => {
          stdout += data.toString();
        });

        stream.stderr.on('data', (data) => {
          stderr += data.toString();
        });
      });
    });
  }

  /**
   * Run a multi-line script through `bash -lc`. The script travels base64-encoded, so
   * quotes, `$`, backticks and newlines in it can never break (or inject into) the SSH exec line.
   */
  executeScript(script, opts = {}) {
    return this.executeCommand(`bash -lc "$(echo ${b64(script)} | base64 -d)"`, opts);
  }

  /** Same as executeScript but as root (via sudo when the SSH user is not root). */
  executeSudoScript(script, opts = {}) {
    if (!this.isConnected || !this.conn) {
      return Promise.reject(new Error('VPS is not connected'));
    }
    const body = `"$(echo ${b64(script)} | base64 -d)"`;
    if (this.config.username === 'root') {
      return this.executeCommand(`bash -c ${body}`, opts);
    }
    if (!this.config.password) {
      return this.executeCommand(`sudo -n bash -c ${body}`, opts);
    }
    const pw = `"$(echo ${b64(this.config.password)} | base64 -d)"`;
    return this.executeCommand(`printf '%s\\n' ${pw} | sudo -S -p '' bash -c ${body}`, opts);
  }

  /**
   * Legacy helper kept for callers that build their own pre-escaped command strings.
   * Prefer executeSudoScript() for anything that contains user input.
   */
  executeSudoCommand(command) {
    if (!this.isConnected || !this.conn) {
      return Promise.reject(new Error('VPS is not connected'));
    }
    if (this.config.username === 'root') {
      return this.executeCommand(command);
    }
    const escapedCommand = command.replace(/"/g, '\\"');
    if (!this.config.password) {
      return this.executeCommand(`sudo -n bash -c "${escapedCommand}"`);
    }
    // The password is passed base64-encoded so characters like $ or " cannot be expanded by the shell.
    const pw = `"$(echo ${b64(this.config.password)} | base64 -d)"`;
    return this.executeCommand(`printf '%s\\n' ${pw} | sudo -S -p '' bash -c "${escapedCommand}"`);
  }

  createShell(options = {}) {
    if (!this.isConnected || !this.conn) {
      throw new Error('VPS is not connected');
    }

    return new Promise((resolve, reject) => {
      this.conn.shell({
        term: 'xterm-256color',
        cols: options.cols || 80,
        rows: options.rows || 24
      }, (err, stream) => {
        if (err) return reject(err);
        resolve(stream);
      });
    });
  }

  async getMetrics() {
    if (!this.isConnected || !this.conn) {
      return null;
    }
    if (this.isFetchingMetrics) {
      return this.lastMetrics || null;
    }

    this.isFetchingMetrics = true;
    try {
      const cmd = `
        echo "===UPTIME==="; uptime;
        echo "===MEM==="; free -m;
        echo "===DISK==="; df -m /;
        echo "===CPU==="; top -bn1 | grep "Cpu(s)" || grep 'cpu ' /proc/stat;
        echo "===NET==="; cat /proc/net/dev | grep -v 'lo' | head -n 3;
      `;

      const res = await this.executeCommand(cmd);
      this.lastMetrics = this.parseMetrics(res.stdout);
      return this.lastMetrics;
    } catch (err) {
      // Return cached metrics without spamming or failing
      return this.lastMetrics || null;
    } finally {
      this.isFetchingMetrics = false;
    }
  }

  parseMetrics(raw) {
    const getSection = (name) => {
      const regex = new RegExp(`===${name}===\\s*([\\s\\S]*?)(?:===|$)`);
      const match = raw.match(regex);
      return match ? match[1].trim() : '';
    };

    const uptimeRaw = getSection('UPTIME');
    const memRaw = getSection('MEM');
    const diskRaw = getSection('DISK');
    const cpuRaw = getSection('CPU');

    // Parse Load Averages
    let loadAvg = [0.0, 0.0, 0.0];
    const loadMatch = uptimeRaw.match(/load average[s]?:\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)/i);
    if (loadMatch) {
      loadAvg = [parseFloat(loadMatch[1]), parseFloat(loadMatch[2]), parseFloat(loadMatch[3])];
    }

    // Parse Memory (MB)
    let memTotal = 16384, memUsed = 6144, memFree = 10240, memPercent = 38;
    const memMatch = memRaw.match(/Mem:\s+(\d+)\s+(\d+)\s+(\d+)(?:\s+\d+\s+\d+\s+(\d+))?/);
    if (memMatch) {
      memTotal = parseInt(memMatch[1], 10);
      memUsed = parseInt(memMatch[2], 10);
      memFree = memMatch[4] ? parseInt(memMatch[4], 10) : parseInt(memMatch[3], 10);
      memPercent = Math.round((memUsed / memTotal) * 100);
    }

    // Parse Disk (MB)
    let diskTotal = 200000, diskUsed = 32000, diskPercent = 16;
    const diskLines = diskRaw.split('\n');
    for (const line of diskLines) {
      if (line.includes('/dev/') || line.endsWith(' /')) {
        const tokens = line.split(/\s+/).filter(Boolean);
        if (tokens.length >= 5) {
          diskTotal = parseInt(tokens[1], 10);
          diskUsed = parseInt(tokens[2], 10);
          diskPercent = parseInt(tokens[4].replace('%', ''), 10) || Math.round((diskUsed / diskTotal) * 100);
          break;
        }
      }
    }

    // Parse CPU
    let cpuPercent = 5;
    if (cpuRaw.includes('Cpu(s)')) {
      const idleMatch = cpuRaw.match(/([0-9.]+)\s*id/);
      if (idleMatch) {
        const idle = parseFloat(idleMatch[1]);
        cpuPercent = Math.max(0, Math.min(100, Math.round(100 - idle)));
      }
    }

    // Parse Uptime snippet
    let uptimeText = 'Active';
    const upMatch = uptimeRaw.match(/up\s+([^,]+(?:,\s*[^,]+)?)/);
    if (upMatch) {
      uptimeText = 'up ' + upMatch[1].trim();
    }

    return {
      timestamp: Date.now(),
      cpu: {
        usagePercent: cpuPercent,
        cores: this.osInfo.cpuCores || 4
      },
      memory: {
        totalMb: memTotal,
        usedMb: memUsed,
        freeMb: memFree,
        usagePercent: memPercent
      },
      disk: {
        totalMb: diskTotal,
        usedMb: diskUsed,
        usagePercent: diskPercent
      },
      loadAvg,
      uptime: uptimeText
    };
  }

  async getProcesses() {
    if (!this.isConnected || !this.conn) return [];
    try {
      const res = await this.executeCommand('ps -eo pid,user,%cpu,%mem,comm,args --sort=-%cpu | head -n 30');
      const lines = res.stdout.trim().split('\n');
      if (lines.length <= 1) return [];

      return lines.slice(1).map(line => {
        const parts = line.trim().split(/\s+/);
        return {
          pid: parts[0],
          user: parts[1],
          cpu: parseFloat(parts[2]),
          mem: parseFloat(parts[3]),
          command: parts[4],
          args: parts.slice(5).join(' ')
        };
      });
    } catch (e) {
      return [];
    }
  }

  async killProcess(pid) {
    if (!this.isConnected || !this.conn) throw new Error('Not connected');
    return this.executeCommand(`kill -9 ${parseInt(pid, 10)}`);
  }

  async getServices() {
    if (!this.isConnected || !this.conn) return [];
    const servicesToCheck = ['nginx', 'docker', 'sshd', 'ufw', 'pm2', 'mysql', 'postgresql', 'cron', 'caddy'];
    const results = [];

    for (const s of servicesToCheck) {
      try {
        const res = await this.executeCommand(`systemctl is-active ${s}`);
        const status = res.stdout.trim() === 'active' ? 'active' : (res.stdout.trim() === 'inactive' ? 'inactive' : 'unknown');
        results.push({ name: s, status });
      } catch (e) {
        results.push({ name: s, status: 'not-installed' });
      }
    }
    return results;
  }

  async controlService(name, action) {
    if (!this.isConnected || !this.conn) throw new Error('Not connected');
    const validActions = ['start', 'stop', 'restart', 'reload'];
    if (!validActions.includes(action)) throw new Error('Invalid service action');
    if (!/^[A-Za-z0-9@._-]{1,64}$/.test(String(name))) throw new Error('Invalid service name');
    return this.executeSudoScript(`systemctl ${action} ${shQuote(name)}`);
  }

  async listFiles(dirPath = '/var/www') {
    if (!this.isConnected || !this.conn) return [];
    const safePath = cleanRemotePath(dirPath);
    const res = await this.executeCommand(`ls -la --time-style=long-iso ${shQuote(safePath)}`);
    
    const lines = res.stdout.trim().split('\n');
    const items = [];

    for (const line of lines) {
      if (line.startsWith('total') || !line.trim()) continue;
      const parts = line.split(/\s+/);
      if (parts.length >= 8) {
        const isDir = parts[0].startsWith('d');
        const name = parts.slice(7).join(' ');
        if (name === '.' || name === '..') continue;
        items.push({
          name,
          isDir,
          permissions: parts[0],
          owner: parts[2],
          size: parts[4],
          modified: `${parts[5]} ${parts[6]}`,
          path: `${safePath}/${name}`.replace(/\/+/g, '/')
        });
      }
    }
    return items;
  }

  async readFile(filePath) {
    if (!this.isConnected || !this.conn) throw new Error('Not connected');
    const safePath = cleanRemotePath(filePath);
    const res = await this.executeCommand(`cat ${shQuote(safePath)}`);
    if (res.code !== 0) throw new Error(res.stderr.trim() || `Cannot read ${safePath}`);
    return res.stdout;
  }

  async uploadBuffer(buffer, remotePath) {
    if (!this.isConnected || !this.conn) {
      return Promise.reject(new Error('VPS is not connected'));
    }
    return new Promise((resolve, reject) => {
      this.conn.sftp((err, sftp) => {
        if (err) {
          if (/channel open failure|no more sessions/i.test(err.message)) {
            console.warn('[SSH] SFTP channel open failure - recycling connection');
            this.reconnect();
          }
          return reject(err);
        }
        const writeStream = sftp.createWriteStream(remotePath);
        writeStream.on('close', () => {
          sftp.end();
          resolve({ success: true, remotePath });
        });
        writeStream.on('error', (e) => {
          sftp.end();
          reject(e);
        });
        writeStream.end(buffer);
      });
    });
  }

  async writeFile(filePath, content) {
    if (!this.isConnected || !this.conn) throw new Error('Not connected');
    const safePath = cleanRemotePath(filePath);
    const encoded = Buffer.from(String(content ?? '')).toString('base64');
    const res = await this.executeCommand(`echo ${encoded} | base64 -d > ${shQuote(safePath)}`);
    if (res.code !== 0) throw new Error(res.stderr.trim() || `Cannot write ${safePath}`);
    return res;
  }

  async deleteItem(targetPath) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const safePath = cleanRemotePath(targetPath);

    // Prevent destructive root or critical OS directory deletion
    const forbidden = [
      '/', '/bin', '/boot', '/dev', '/etc', '/home', '/lib', '/lib32', '/lib64',
      '/lost+found', '/media', '/mnt', '/opt', '/proc', '/root', '/run', '/sbin',
      '/snap', '/srv', '/sys', '/tmp', '/usr', '/var', '/var/www', '/opt/uptrix-apps'
    ];
    if (forbidden.includes(safePath)) {
      throw new Error(`Safety protection: Cannot delete protected system path "${safePath}"`);
    }

    const res = await this.executeSudoScript(`rm -rf -- ${shQuote(safePath)}`);
    if (res.code !== 0) {
      throw new Error(res.stderr.trim() || `Could not delete ${safePath}`);
    }
    return { success: true, deletedPath: safePath };
  }

  async createFolder(folderPath) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const safePath = cleanRemotePath(folderPath);
    const user = String(this.config.username || '');
    if (!/^[a-z_][a-z0-9_-]{0,31}$/i.test(user)) throw new Error('Unsupported SSH username');
    // chown only the new folder itself (never recursively - it may already contain data)
    const res = await this.executeSudoScript(`mkdir -p ${shQuote(safePath)} && chown ${user}:${user} ${shQuote(safePath)}`);
    if (res.code !== 0) {
      throw new Error(res.stderr.trim() || `Could not create ${safePath}`);
    }
    return { success: true, folderPath: safePath };
  }
}

export const sshManager = new SSHManager();
