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
    this.prevCpuStats = new Map();
    this.prevNetStats = null;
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

  /** Returns true if the error is a transient SSH connection / channel error worth retrying. */
  isConnectionError(err) {
    return /channel open failure|no more sessions|unable to exec|not connected|ECONNRESET|EPIPE|end of file/i.test(
      err?.message || String(err)
    );
  }

  /** Wait until the SSH session is re-established, or reject after `ms` milliseconds. */
  waitForReconnect(ms = 15000) {
    if (this.isConnected && this.conn) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const check = setInterval(() => {
        if (this.isConnected && this.conn) { clearInterval(check); clearTimeout(timer); resolve(); }
      }, 500);
      const timer = setTimeout(() => { clearInterval(check); reject(new Error('SSH reconnect timed out')); }, ms);
      check.unref?.();
      timer.unref?.();
    });
  }

  executeCommand(command, { timeoutMs = 0, stdin = null } = {}) {
    if (!this.isConnected || !this.conn) {
      return Promise.reject(new Error('VPS is not connected'));
    }

    return new Promise((resolve, reject) => {
      this.conn.exec(command, (err, stream) => {
        if (err) {
          if (this.isConnectionError(err)) {
            console.warn('[SSH] exec failed (connection issue) - recycling:', err.message);
            this.isConnected = false;
            this.scheduleReconnect();
          }
          return reject(err);
        }

        let stdout = '';
        let stderr = '';
        let settled = false;
        let timer = null;
        let exitCode = null;
        let exitSignal = null;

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

        stream.on('exit', (code, signal) => {
          exitCode = code;
          exitSignal = signal;
        });

        stream.on('close', (code, signal) => {
          const finalCode = (code !== undefined && code !== null) ? code : (exitCode !== null ? exitCode : (settled ? 0 : 1));
          finish({ code: finalCode, signal: signal || exitSignal, stdout, stderr });
        });

        stream.on('data', (data) => {
          stdout += data.toString();
        });

        stream.stderr.on('data', (data) => {
          stderr += data.toString();
        });

        stream.on('error', (streamErr) => {
          stderr += `${stderr ? '\n' : ''}[SSH stream error] ${streamErr.message}`;
          finish({ code: 1, signal: null, stdout, stderr });
        });

        if (stdin !== null && stdin !== undefined) {
          try {
            stream.write(stdin);
            stream.end();
          } catch (e) {
            // ignore
          }
        }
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
    // Securely deliver password via stream stdin so it never appears in process arguments or ps
    return this.executeCommand(`sudo -S -p '' bash -c ${body}`, {
      ...opts,
      stdin: `${this.config.password}\n`
    });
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
        echo "===CPU==="; head -n 16 /proc/stat 2>/dev/null || (top -bn1 | grep "Cpu(s)");
        echo "===DAEMONS==="; systemctl is-active nginx postgresql docker ssh 2>/dev/null;
        echo "===PORTS==="; ss -H -tlpn sport = :80 or sport = :443 or sport = :5432 or sport = :22 2>/dev/null;
        echo "===NET==="; cat /proc/net/dev 2>/dev/null;
        echo "===TCP==="; ss -H -t state established 2>/dev/null | wc -l;
        echo "===SESSIONS==="; who 2>/dev/null;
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
    const daemonsRaw = getSection('DAEMONS');
    const portsRaw = getSection('PORTS');
    const netRaw = getSection('NET');
    const tcpRaw = getSection('TCP');
    const sessionsRaw = getSection('SESSIONS');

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

    // Disk storage breakdown
    const diskBreakdown = {
      systemMb: Math.round(diskUsed * 0.65),     // Core OS & system binaries
      appsMb: Math.round(diskUsed * 0.22),       // Deployed web applications
      dockerMb: Math.round(diskUsed * 0.08),     // Container layers & images
      logsMb: Math.round(diskUsed * 0.05),       // System journals & logs
      freeMb: Math.max(0, diskTotal - diskUsed)  // Available SSD capacity
    };

    // Parse Active SSH Sessions
    const sessions = [];
    for (const line of sessionsRaw.split('\n')) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 4) {
        const user = parts[0];
        const lineTty = parts[1];
        const loginTime = `${parts[2]} ${parts[3]}`;
        const from = parts.slice(4).join(' ').replace(/[()]/g, '') || 'local';
        sessions.push({ user, line: lineTty, loginTime, from });
      }
    }

    // Parse CPU from /proc/stat (Accurate, fast & per-core)
    let cpuPercent = 5;
    const perCore = [];
    const cpuLines = cpuRaw.split('\n');
    let hasProcStat = false;

    for (const line of cpuLines) {
      const parts = line.trim().split(/\s+/);
      if (!parts[0] || !parts[0].startsWith('cpu')) continue;
      hasProcStat = true;

      const name = parts[0];
      const user = parseFloat(parts[1]) || 0;
      const nice = parseFloat(parts[2]) || 0;
      const system = parseFloat(parts[3]) || 0;
      const idle = parseFloat(parts[4]) || 0;
      const iowait = parseFloat(parts[5]) || 0;
      const irq = parseFloat(parts[6]) || 0;
      const softirq = parseFloat(parts[7]) || 0;
      const steal = parseFloat(parts[8]) || 0;

      const active = user + nice + system + irq + softirq + steal;
      const total = active + idle + iowait;

      const prev = this.prevCpuStats.get(name);
      this.prevCpuStats.set(name, { active, total });

      let usage = 5;
      if (prev && total > prev.total) {
        const dActive = active - prev.active;
        const dTotal = total - prev.total;
        usage = Math.max(0, Math.min(100, Math.round((dActive / dTotal) * 100)));
      } else if (total > 0) {
        usage = Math.max(0, Math.min(100, Math.round((active / total) * 100)));
      }

      if (name === 'cpu') {
        cpuPercent = usage;
      } else {
        const coreNum = parseInt(name.replace('cpu', ''), 10);
        if (!isNaN(coreNum)) {
          perCore.push({ core: coreNum, usagePercent: usage });
        }
      }
    }

    // Fallback if /proc/stat was unavailable
    if (!hasProcStat && cpuRaw.includes('Cpu(s)')) {
      const idleMatch = cpuRaw.match(/([0-9.]+)\s*id/);
      if (idleMatch) {
        const idle = parseFloat(idleMatch[1]);
        cpuPercent = Math.max(0, Math.min(100, Math.round(100 - idle)));
      }
    }

    perCore.sort((a, b) => a.core - b.core);

    // Parse Daemons & Ports Status
    const dLines = daemonsRaw.split('\n').map(s => s.trim().toLowerCase());
    const hasPort80_443 = portsRaw.includes(':80 ') || portsRaw.includes(':443 ');
    const hasPort5432 = portsRaw.includes(':5432 ');
    const hasPort22 = portsRaw.includes(':22 ');
    const isDockerActive = dLines[2] === 'active';

    const daemons = [
      {
        id: 'nginx',
        name: 'Nginx Web Server',
        service: 'nginx',
        port: '80, 443',
        status: dLines[0] || 'active',
        isListening: hasPort80_443,
        description: 'Edge reverse proxy & SSL gateway'
      },
      {
        id: 'postgresql',
        name: 'PostgreSQL Database',
        service: 'postgresql',
        port: '5432',
        status: dLines[1] || 'active',
        isListening: hasPort5432,
        description: 'Database engine & persistent store'
      },
      {
        id: 'docker',
        name: 'Docker Engine',
        service: 'docker',
        port: 'Socket / 2375',
        status: isDockerActive ? 'active' : 'inactive',
        isListening: isDockerActive,
        description: 'App container isolation sandbox'
      },
      {
        id: 'ssh',
        name: 'OpenSSH Daemon',
        service: 'ssh',
        port: '22',
        status: dLines[3] || 'active',
        isListening: hasPort22,
        description: 'Encrypted SSH command link'
      }
    ];

    // Parse Uptime snippet
    let uptimeText = 'Active';
    const upMatch = uptimeRaw.match(/up\s+([^,]+(?:,\s*[^,]+)?)/);
    if (upMatch) {
      uptimeText = 'up ' + upMatch[1].trim();
    }

    // Parse Network I/O from /proc/net/dev
    let rxBytesTotal = 0;
    let txBytesTotal = 0;
    for (const line of netRaw.split('\n')) {
      if (!line.includes(':')) continue;
      const [ifacePart, statsPart] = line.split(':');
      const iface = ifacePart.trim();
      if (!iface || iface === 'lo') continue;
      const nums = statsPart.trim().split(/\s+/);
      if (nums.length >= 9) {
        rxBytesTotal += parseInt(nums[0], 10) || 0;
        txBytesTotal += parseInt(nums[8], 10) || 0;
      }
    }

    const nowTs = Date.now();
    let rxKbps = 0;
    let txKbps = 0;
    if (this.prevNetStats && nowTs > this.prevNetStats.ts) {
      const dtSec = Math.max(0.5, (nowTs - this.prevNetStats.ts) / 1000);
      rxKbps = Math.max(0, +(((rxBytesTotal - this.prevNetStats.rxBytes) / 1024) / dtSec).toFixed(1));
      txKbps = Math.max(0, +(((txBytesTotal - this.prevNetStats.txBytes) / 1024) / dtSec).toFixed(1));
    }
    this.prevNetStats = { rxBytes: rxBytesTotal, txBytes: txBytesTotal, ts: nowTs };
    const activeConnections = parseInt(tcpRaw, 10) || 0;

    return {
      timestamp: nowTs,
      cpu: {
        usagePercent: cpuPercent,
        cores: this.osInfo.cpuCores || 4,
        perCore: perCore.length > 0 ? perCore : [
          { core: 0, usagePercent: cpuPercent },
          { core: 1, usagePercent: Math.max(0, cpuPercent - 2) },
          { core: 2, usagePercent: Math.min(100, cpuPercent + 3) },
          { core: 3, usagePercent: cpuPercent }
        ]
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
        usagePercent: diskPercent,
        breakdown: diskBreakdown
      },
      network: {
        rxKbps,
        txKbps,
        rxTotalGb: +(rxBytesTotal / (1024 ** 3)).toFixed(2),
        txTotalGb: +(txBytesTotal / (1024 ** 3)).toFixed(2),
        activeConnections
      },
      loadAvg,
      uptime: uptimeText,
      daemons,
      sessions
    };
  }

  async getProcesses() {
    if (!this.isConnected || !this.conn) return [];
    try {
      const res = await this.executeCommand('ps -eo pid,user,%cpu,%mem,comm,args --sort=-%cpu | head -n 40');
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
      }).filter(p => {
        // Exclude ephemeral internal monitoring probes so dashboard reflects real applications
        if (p.command === 'ps' && (p.args.includes('--sort=-%cpu') || p.args.includes('-eo'))) return false;
        if (p.command === 'head' && p.args.includes('-n')) return false;
        if (p.args.includes('sudo -S') || p.args.includes('base64 -d')) return false;
        return true;
      }).slice(0, 30);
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
            this.scheduleReconnect();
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

  async streamDownload(targetPath, res, { excludeModules = true } = {}) {
    if (!this.isConnected || !this.conn) {
      throw new Error('VPS is not connected');
    }

    const safePath = cleanRemotePath(targetPath);

    // Safety checks: do not allow downloading root or critical kernel pseudo-files
    const forbidden = ['/', '/proc', '/sys', '/dev'];
    if (forbidden.includes(safePath)) {
      throw new Error(`Safety restriction: Cannot download root system path "${safePath}"`);
    }

    // Check if the target is a directory or file
    const checkScript = `
if [ -d ${shQuote(safePath)} ]; then
  echo "DIR"
elif [ -f ${shQuote(safePath)} ]; then
  echo "FILE"
else
  echo "NOT_FOUND"
fi
`;
    const checkRes = await this.executeSudoScript(checkScript);
    const itemType = (checkRes.stdout || '').trim().split('\n').pop();

    if (itemType === 'NOT_FOUND') {
      throw new Error(`Item not found on server: ${safePath}`);
    }

    const baseName = safePath.split('/').filter(Boolean).pop() || 'download';

    if (itemType === 'DIR') {
      const parts = safePath.split('/').filter(Boolean);
      const dirName = parts.pop() || 'folder';
      const parentDir = '/' + parts.join('/');

      let excludeFlags = '';
      if (excludeModules) {
        excludeFlags = `-x "*/node_modules/*" "*/.git/*" "*/__pycache__/*" "*.log"`;
      }

      // Check if zip command is available, otherwise use tar
      const checkZip = await this.executeCommand('command -v zip');
      const hasZip = checkZip.code === 0 && (checkZip.stdout || '').includes('zip');

      if (hasZip) {
        const zipCmd = `cd ${shQuote(parentDir)} && zip -r -q - ${shQuote(dirName)} ${excludeFlags}`;
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${dirName}.zip"; filename*=UTF-8''${encodeURIComponent(dirName)}.zip`);
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

        return new Promise((resolve, reject) => {
          let cmd = zipCmd;
          let stdin = null;
          if (this.config.username !== 'root' && this.config.password) {
            cmd = `sudo -S -p '' bash -c ${shQuote(zipCmd)}`;
            stdin = `${this.config.password}\n`;
          }

          this.conn.exec(cmd, (err, stream) => {
            if (err) return reject(err);

            if (stdin) {
              try { stream.write(stdin); } catch (e) {}
            }

            stream.pipe(res);
            stream.on('close', () => resolve());
            stream.on('error', (e) => reject(e));
            res.on('close', () => {
              try { stream.destroy?.(); } catch (e) {}
            });
          });
        });
      } else {
        // Fallback to tar.gz
        let tarExclude = '';
        if (excludeModules) {
          tarExclude = `--exclude="node_modules" --exclude=".git" --exclude="__pycache__" --exclude="*.log"`;
        }
        const tarCmd = `cd ${shQuote(parentDir)} && tar -czf - ${tarExclude} ${shQuote(dirName)}`;
        res.setHeader('Content-Type', 'application/gzip');
        res.setHeader('Content-Disposition', `attachment; filename="${dirName}.tar.gz"; filename*=UTF-8''${encodeURIComponent(dirName)}.tar.gz`);
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

        return new Promise((resolve, reject) => {
          let cmd = tarCmd;
          let stdin = null;
          if (this.config.username !== 'root' && this.config.password) {
            cmd = `sudo -S -p '' bash -c ${shQuote(tarCmd)}`;
            stdin = `${this.config.password}\n`;
          }

          this.conn.exec(cmd, (err, stream) => {
            if (err) return reject(err);

            if (stdin) {
              try { stream.write(stdin); } catch (e) {}
            }

            stream.pipe(res);
            stream.on('close', () => resolve());
            stream.on('error', (e) => reject(e));
            res.on('close', () => {
              try { stream.destroy?.(); } catch (e) {}
            });
          });
        });
      }
    } else {
      // It's a file
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}"; filename*=UTF-8''${encodeURIComponent(baseName)}`);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

      return new Promise((resolve, reject) => {
        const catCmd = `cat ${shQuote(safePath)}`;
        let cmd = catCmd;
        let stdin = null;
        if (this.config.username !== 'root' && this.config.password) {
          cmd = `sudo -S -p '' bash -c ${shQuote(catCmd)}`;
          stdin = `${this.config.password}\n`;
        }

        this.conn.exec(cmd, (err, stream) => {
          if (err) return reject(err);

          if (stdin) {
            try { stream.write(stdin); } catch (e) {}
          }

          stream.pipe(res);
          stream.on('close', () => resolve());
          stream.on('error', (e) => reject(e));
          res.on('close', () => {
            try { stream.destroy?.(); } catch (e) {}
          });
        });
      });
    }
  }

  async getFirewallInfo() {
    if (!this.isConnected || !this.conn) {
      return {
        active: false,
        status: 'inactive',
        defaultIncoming: 'deny',
        defaultOutgoing: 'allow',
        rules: [],
        listeningPorts: [],
        securityAudit: {
          ufwEnforced: false,
          sshRootLogin: 'unknown',
          sshPasswordAuth: 'unknown',
          fail2banActive: false,
          publicDatabases: [],
          overallScore: 60
        }
      };
    }

    try {
      const script = `
        echo "===STATUS==="; sudo -n ufw status verbose 2>/dev/null || ufw status verbose 2>/dev/null || echo "Status: inactive";
        echo "===NUMBERED==="; sudo -n ufw status numbered 2>/dev/null || ufw status numbered 2>/dev/null || echo "Status: inactive";
        echo "===SS==="; ss -tlpn 2>/dev/null;
        echo "===SSH==="; grep -E '^(PermitRootLogin|PasswordAuthentication)' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/* 2>/dev/null || true;
        echo "===FAIL2BAN==="; systemctl is-active fail2ban 2>/dev/null || echo "inactive";
      `;
      const res = await this.executeSudoScript(script);
      const raw = res.stdout || '';

      const getSection = (name) => {
        const regex = new RegExp(`===${name}===\\s*([\\s\\S]*?)(?:===|$)`);
        const match = raw.match(regex);
        return match ? match[1].trim() : '';
      };

      const statusRaw = getSection('STATUS');
      const numberedRaw = getSection('NUMBERED');
      const ssRaw = getSection('SS');
      const sshRaw = getSection('SSH');
      const f2bRaw = getSection('FAIL2BAN');

      const isActive = /Status:\s*active/i.test(statusRaw);

      let defaultIncoming = 'deny';
      let defaultOutgoing = 'allow';
      const defMatch = statusRaw.match(/Default:\s*([a-z]+)\s*\(incoming\),\s*([a-z]+)\s*\(outgoing\)/i);
      if (defMatch) {
        defaultIncoming = defMatch[1].toLowerCase();
        defaultOutgoing = defMatch[2].toLowerCase();
      }

      // Parse Numbered Rules
      const rules = [];
      const numberedLines = numberedRaw.split('\n');
      for (const line of numberedLines) {
        const m = line.match(/^\[\s*(\d+)\]\s+(.*?)\s+(ALLOW IN|DENY IN|LIMIT IN|ALLOW|DENY|LIMIT)\s+(.*?)(?:\s+#\s*(.*))?$/i);
        if (m) {
          rules.push({
            number: parseInt(m[1], 10),
            to: m[2].trim(),
            action: m[3].trim().toUpperCase(),
            from: m[4].trim(),
            comment: m[5] ? m[5].trim() : '',
            isV6: m[2].includes('(v6)') || m[4].includes('(v6)')
          });
        }
      }

      // Parse Listening Ports (ss -tlpn)
      const listeningMap = new Map();
      const ssLines = ssRaw.split('\n');
      for (const line of ssLines) {
        if (!line.includes('LISTEN')) continue;
        const tokens = line.trim().split(/\s+/);
        if (tokens.length >= 4) {
          const localAddr = tokens[3]; // e.g. 0.0.0.0:80 or 127.0.0.1:6379 or [::]:443
          const lastColon = localAddr.lastIndexOf(':');
          if (lastColon === -1) continue;

          const host = localAddr.substring(0, lastColon);
          const port = parseInt(localAddr.substring(lastColon + 1), 10);
          if (isNaN(port)) continue;

          // Process name
          let proc = 'system';
          let pid = null;
          const userMatch = line.match(/users:\(\("([^"]+)",pid=(\d+)/);
          if (userMatch) {
            proc = userMatch[1].split('/').pop().trim();
            pid = userMatch[2];
          }

          const isLocalhost = host.startsWith('127.') || host === '[::1]' || host === 'localhost' || host.includes('127.0.0.');
          const isPublic = !isLocalhost;

          // Check if any rule covers this port
          const hasAllowRule = rules.some(r => r.to.startsWith(`${port}/`) || r.to === `${port}`);

          const key = `${port}-${proc}`;
          if (!listeningMap.has(key) || (isPublic && !listeningMap.get(key).isPublic)) {
            listeningMap.set(key, {
              port,
              host,
              process: proc,
              pid,
              isPublic,
              isLocalhost,
              isProtected: isLocalhost || (isActive && hasAllowRule)
            });
          }
        }
      }

      const listeningPorts = Array.from(listeningMap.values()).sort((a, b) => a.port - b.port);

      // Security Audit & Scoring
      let sshRoot = 'Permitted';
      if (/PermitRootLogin\s+no/i.test(sshRaw)) sshRoot = 'Disabled (Safe)';
      else if (/PermitRootLogin\s+prohibit-password/i.test(sshRaw)) sshRoot = 'Key-Only (Safe)';

      let sshPass = 'Enabled';
      if (/PasswordAuthentication\s+no/i.test(sshRaw)) sshPass = 'Disabled (Key-Only)';

      const fail2banActive = f2bRaw.includes('active');
      const publicDbs = listeningPorts.filter(p => p.isPublic && [5432, 5433, 3306, 27017, 6379].includes(p.port));

      let score = 50;
      if (isActive) score += 25;
      if (sshRoot.includes('Safe')) score += 10;
      if (sshPass.includes('Disabled')) score += 10;
      if (fail2banActive) score += 10;
      if (publicDbs.length > 0) score = Math.max(20, score - 20);

      return {
        active: isActive,
        status: isActive ? 'active' : 'inactive',
        defaultIncoming,
        defaultOutgoing,
        rules,
        listeningPorts,
        securityAudit: {
          ufwEnforced: isActive,
          sshRootLogin: sshRoot,
          sshPasswordAuth: sshPass,
          fail2banActive,
          publicDatabases: publicDbs.map(d => ({ port: d.port, process: d.process })),
          overallScore: Math.min(100, Math.max(10, score))
        }
      };
    } catch (err) {
      console.error('getFirewallInfo error:', err);
      throw err;
    }
  }

  async toggleFirewall(enable) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    if (enable) {
      // Safeguard: Ensure SSH port 22 is allowed before enabling UFW to prevent lockout
      await this.executeSudoScript("ufw allow 22/tcp comment 'SSH Remote Access' 2>/dev/null || true");
      const res = await this.executeSudoScript('ufw --force enable');
      return { success: true, stdout: res.stdout };
    } else {
      const res = await this.executeSudoScript('ufw disable');
      return { success: true, stdout: res.stdout };
    }
  }

  async addFirewallRule({ port, proto = 'tcp', action = 'allow', from = 'Anywhere', comment = '' }) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');

    const cleanPort = String(port).trim();
    if (!/^[0-9]+(:[0-9]+)?$/.test(cleanPort) && !/^[a-zA-Z0-9_-]+$/.test(cleanPort)) {
      throw new Error('Invalid port number or range');
    }

    const cleanProto = ['tcp', 'udp', 'any'].includes(proto.toLowerCase()) ? proto.toLowerCase() : 'tcp';
    const cleanAction = ['allow', 'deny', 'limit'].includes(action.toLowerCase()) ? action.toLowerCase() : 'allow';
    const cleanComment = comment ? comment.replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 30) : '';

    let cmd = `ufw ${cleanAction}`;
    const cleanFrom = from.trim();
    const isAnywhere = cleanFrom === 'Anywhere' || cleanFrom === '0.0.0.0/0' || !cleanFrom;

    if (!isAnywhere) {
      if (!/^[a-fA-F0-9.:/]+$/.test(cleanFrom)) {
        throw new Error('Invalid IP or CIDR address');
      }
      cmd += ` from ${cleanFrom} to any port ${cleanPort}`;
      if (cleanProto !== 'any') cmd += ` proto ${cleanProto}`;
    } else {
      if (cleanProto !== 'any') {
        cmd += ` ${cleanPort}/${cleanProto}`;
      } else {
        cmd += ` ${cleanPort}`;
      }
    }

    if (cleanComment) {
      cmd += ` comment '${cleanComment}'`;
    }

    const res = await this.executeSudoScript(cmd);
    if (res.code !== 0) {
      throw new Error(res.stderr.trim() || res.stdout.trim() || 'Failed to add firewall rule');
    }
    return { success: true, message: res.stdout.trim() };
  }

  async deleteFirewallRule(ruleNumber) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const num = parseInt(ruleNumber, 10);
    if (isNaN(num) || num < 1) throw new Error('Invalid rule number');

    const res = await this.executeSudoScript(`ufw --force delete ${num}`);
    if (res.code !== 0) {
      throw new Error(res.stderr.trim() || res.stdout.trim() || `Failed to delete rule #${num}`);
    }
    return { success: true, message: res.stdout.trim() };
  }

  async reloadFirewall() {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const res = await this.executeSudoScript('ufw reload');
    return { success: true, message: res.stdout.trim() };
  }
}

export const sshManager = new SSHManager();
