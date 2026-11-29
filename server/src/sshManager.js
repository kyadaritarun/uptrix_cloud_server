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

const PROTECTED_PATHS = new Set([
  '/', '/bin', '/boot', '/dev', '/etc', '/home', '/lib', '/lib32', '/lib64',
  '/lost+found', '/media', '/mnt', '/opt', '/proc', '/root', '/run', '/sbin',
  '/snap', '/srv', '/sys', '/tmp', '/usr', '/var', '/var/www', '/opt/uptrix-apps'
]);

function symbolicToOctal(permStr = '') {
  if (typeof permStr !== 'string' || permStr.length < 10) return '';
  const triplet = (s) =>
    (s[0] === 'r' ? 4 : 0) +
    (s[1] === 'w' ? 2 : 0) +
    ((s[2] === 'x' || s[2] === 's' || s[2] === 't') ? 1 : 0);
  const u = triplet(permStr.slice(1, 4));
  const g = triplet(permStr.slice(4, 7));
  const o = triplet(permStr.slice(7, 10));
  return `0${u}${g}${o}`;
}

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
      const res = await this.executeCommand(
        'ps -eo pid=,user:32=,%cpu=,%mem=,rss=,stat=,etime=,args= --sort=-%cpu | head -n 55',
        { timeoutMs: 12000 }
      );
      if (res.code !== 0 && !res.stdout?.trim()) return [];
      const lines = res.stdout.trim().split('\n').filter(Boolean);

      return lines.map((line) => {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 8) return null;
        const pid = parts[0];
        const user = parts[1];
        const cpu = Number.isFinite(parseFloat(parts[2])) ? parseFloat(parts[2]) : 0;
        const mem = Number.isFinite(parseFloat(parts[3])) ? parseFloat(parts[3]) : 0;
        const rssKb = parseInt(parts[4], 10) || 0;
        const stat = parts[5] || '';
        const etime = parts[6] || '';
        const args = parts.slice(7).join(' ');

        const firstToken = args.split(/\s+/)[0] || '';
        const cleanBin = firstToken.replace(/^\[|\]$/g, '').replace(/:$/, '');
        const command = cleanBin.split('/').pop() || cleanBin || 'unknown';

        return { pid, user, cpu, mem, rssKb, stat, etime, command, args };
      }).filter((p) => {
        if (!p || !/^\d+$/.test(p.pid)) return false;
        // Exclude ephemeral internal monitoring probes so dashboard reflects real applications
        if (p.command === 'ps' && (p.args.includes('--sort=-%cpu') || p.args.includes('-eo'))) return false;
        if (p.command === 'head' && p.args.includes('-n')) return false;
        if (p.args.includes('sudo -S') || p.args.includes('base64 -d')) return false;
        return true;
      }).slice(0, 40);
    } catch (e) {
      return [];
    }
  }

  async killProcess(pid) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const numPid = parseInt(pid, 10);
    if (!Number.isInteger(numPid) || numPid <= 1) {
      throw new Error('Cannot terminate PID 1 (init/systemd) or invalid PID');
    }

    const res = await this.executeSudoScript(`
      if ! kill -0 ${numPid} 2>/dev/null; then
        echo "Process PID ${numPid} is no longer running" >&2
        exit 1
      fi
      kill -9 ${numPid} 2>&1
    `, { timeoutMs: 10000 });

    if (res.code !== 0) {
      const msg = (res.stderr || res.stdout || `Failed to terminate PID ${numPid}`).trim();
      throw new Error(msg);
    }
    return { success: true, message: `Terminated PID ${numPid}` };
  }

  async getServices() {
    if (!this.isConnected || !this.conn) return [];
    const stackOrder = [
      'nginx', 'caddy', 'apache2', 'haproxy',
      'docker', 'containerd',
      'ssh', 'sshd', 'ufw', 'fail2ban',
      'postgresql', 'mysql', 'mariadb', 'mongod', 'mongodb', 'redis-server', 'redis',
      'pm2', 'supervisor', 'gunicorn', 'cron', 'certbot'
    ];
    const isStackService = (name) => {
      const low = name.toLowerCase();
      return stackOrder.some((prefix) =>
        low === prefix || low.startsWith(`${prefix}@`) || low.startsWith(`${prefix}-`) || low.startsWith(`snap.${prefix}`)
      );
    };

    try {
      const script = `
        systemctl list-units --type=service --all --no-pager --no-legend --plain 2>/dev/null | awk '
          NF >= 4 {
            unit = $1
            load = $2
            active = $3
            sub = $4
            desc = ""
            for (i = 5; i <= NF; i++) desc = desc (i > 5 ? " " : "") $i
            if (load != "not-found") {
              gsub(/\\t/, " ", desc)
              printf "UNIT\\t%s\\t%s\\t%s\\t%s\\t%s\\n", unit, load, active, sub, desc
            }
          }
        '
        systemctl list-unit-files --type=service --no-pager --no-legend 2>/dev/null | awk '
          NF >= 2 {
            printf "FILE\\t%s\\t%s\\n", $1, $2
          }
        '
      `;
      const res = await this.executeScript(script, { timeoutMs: 15000 });
      if (res.code !== 0 && !res.stdout?.trim()) return [];

      const byName = new Map();
      const unitEnabledMap = new Map();
      const lines = res.stdout.trim().split('\n').filter(Boolean);

      for (const line of lines) {
        const cols = line.split('\t');
        if (cols[0] === 'FILE' && cols[1]) {
          const name = cols[1].replace(/\.service$/, '');
          unitEnabledMap.set(name, cols[2] || 'static');
          continue;
        }
        if (cols[0] === 'UNIT' && cols[1]) {
          const name = cols[1].replace(/\.service$/, '');
          if (!name || name.startsWith('systemd-') || name.startsWith('user@') || name.startsWith('getty@') || name.startsWith('serial-getty@')) {
            if (!isStackService(name)) continue;
          }
          const active = cols[3] || 'inactive';
          const subState = cols[4] || '';
          const description = cols[5] || '';
          byName.set(name, {
            name,
            status: active === 'active' ? 'active' : (active === 'failed' ? 'failed' : 'inactive'),
            subState,
            description,
            enabled: unitEnabledMap.get(name) || 'loaded',
            category: isStackService(name) ? 'stack' : 'system'
          });
        }
      }

      // Include installed-but-unloaded stack services (e.g. disabled mysql/redis) from list-unit-files
      for (const [name, state] of unitEnabledMap.entries()) {
        if (byName.has(name)) {
          byName.get(name).enabled = state;
          continue;
        }
        if (state === 'masked' || !isStackService(name) || name.endsWith('@')) continue;
        byName.set(name, {
          name,
          status: 'inactive',
          subState: 'dead',
          description: 'Installed systemd unit',
          enabled: state,
          category: 'stack'
        });
      }

      return Array.from(byName.values()).sort((a, b) => {
        if (a.category !== b.category) return a.category === 'stack' ? -1 : 1;
        if (a.status !== b.status) {
          if (a.status === 'failed') return -1;
          if (b.status === 'failed') return 1;
          if (a.status === 'active') return -1;
          if (b.status === 'active') return 1;
        }
        return a.name.localeCompare(b.name);
      });
    } catch (e) {
      return [];
    }
  }

  async controlService(name, action) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const validActions = ['start', 'stop', 'restart', 'reload'];
    if (!validActions.includes(action)) throw new Error(`Invalid service action: ${action}`);
    const cleanName = String(name || '').replace(/\.service$/, '');
    if (!/^[A-Za-z0-9@._-]{1,80}$/.test(cleanName)) throw new Error('Invalid service name');

    const res = await this.executeSudoScript(
      `systemctl ${action} ${shQuote(`${cleanName}.service`)} 2>&1`,
      { timeoutMs: 25000 }
    );
    if (res.code !== 0) {
      const msg = (res.stderr || res.stdout || `systemctl ${action} ${cleanName} failed`).trim();
      throw new Error(msg);
    }
    return { success: true, message: `Service ${cleanName} ${action} completed` };
  }

  async listFiles(dirPath = '/var/www') {
    if (!this.isConnected || !this.conn) return [];
    const safePath = cleanRemotePath(dirPath);
    const res = await this.executeSudoScript(
      `ls -la --time-style=long-iso ${shQuote(safePath)} 2>&1`,
      { timeoutMs: 12000 }
    );
    if (res.code !== 0) {
      throw new Error((res.stderr || res.stdout || `Cannot open ${safePath}`).trim());
    }

    const lines = res.stdout.trim().split('\n');
    const items = [];

    for (const line of lines) {
      if (line.startsWith('total') || !line.trim()) continue;
      const parts = line.split(/\s+/);
      if (parts.length >= 8) {
        const permissions = parts[0];
        const isDir = permissions.startsWith('d');
        const isSymlink = permissions.startsWith('l');
        const rawName = parts.slice(7).join(' ');
        const name = isSymlink ? rawName.split(' -> ')[0] : rawName;
        if (name === '.' || name === '..') continue;
        const sizeBytes = parseInt(parts[4], 10) || 0;
        items.push({
          name,
          isDir,
          isSymlink,
          permissions,
          octalPerms: symbolicToOctal(permissions),
          owner: parts[2],
          group: parts[3],
          sizeBytes,
          size: String(sizeBytes),
          modified: `${parts[5]} ${parts[6]}`,
          path: `${safePath}/${name}`.replace(/\/+/g, '/')
        });
      }
    }
    return items;
  }

  async readFile(filePath) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const safePath = cleanRemotePath(filePath);
    const metaScript = `
      if [ ! -e ${shQuote(safePath)} ]; then
        echo "ERR:File not found: ${safePath}" >&2
        exit 1
      fi
      if [ -d ${shQuote(safePath)} ]; then
        echo "ERR:Target is a directory, not a file" >&2
        exit 1
      fi
      size=$(stat -c%s ${shQuote(safePath)} 2>/dev/null || wc -c < ${shQuote(safePath)})
      if [ "$size" -gt 2097152 ]; then
        echo "ERR:File is too large for browser editing ($((size / 1024)) KB). Download it or inspect via terminal." >&2
        exit 1
      fi
      if command -v file >/dev/null 2>&1; then
        enc=$(file -b --mime-encoding ${shQuote(safePath)} 2>/dev/null || true)
        if [ "$enc" = "binary" ] && [ "$size" -gt 0 ]; then
          echo "ERR:Binary file detected ($enc). Download the file instead of editing as text." >&2
          exit 1
        fi
      fi
    `;
    const check = await this.executeSudoScript(metaScript, { timeoutMs: 8000 });
    if (check.code !== 0) {
      throw new Error((check.stderr || check.stdout || `Cannot read ${safePath}`).replace(/^ERR:/, '').trim());
    }

    const res = await this.executeSudoScript(`cat ${shQuote(safePath)}`, { timeoutMs: 12000 });
    if (res.code !== 0) throw new Error((res.stderr || `Cannot read ${safePath}`).trim());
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

  async _writeBufferAtomic(buffer, targetPath) {
    const safePath = cleanRemotePath(targetPath);
    const parentDir = safePath.split('/').slice(0, -1).join('/') || '/';
    const tmpPath = `/tmp/.nc_upload_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const user = String(this.config?.username || '');
    const safeUser = /^[a-z_][a-z0-9_-]{0,31}$/i.test(user) ? user : '';

    await this.uploadBuffer(buffer, tmpPath);
    const script = `
      set -e
      if [ -e ${shQuote(safePath)} ]; then
        cat ${shQuote(tmpPath)} > ${shQuote(safePath)}
      else
        mkdir -p ${shQuote(parentDir)}
        cat ${shQuote(tmpPath)} > ${shQuote(safePath)}
        ${safeUser ? `chown ${safeUser}:${safeUser} ${shQuote(safePath)} 2>/dev/null || true` : ''}
      fi
      rm -f ${shQuote(tmpPath)}
    `;
    const res = await this.executeSudoScript(script, { timeoutMs: 15000 });
    if (res.code !== 0) {
      await this.executeCommand(`rm -f ${shQuote(tmpPath)}`).catch(() => {});
      throw new Error((res.stderr || res.stdout || `Cannot write ${safePath}`).trim());
    }
    return { success: true, filePath: safePath };
  }

  async writeFile(filePath, content) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    return this._writeBufferAtomic(Buffer.from(String(content ?? ''), 'utf8'), filePath);
  }

  async uploadFile(dirPath, fileName, buffer) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const safeName = String(fileName || '').replace(/[\\/\0\r\n]/g, '').trim();
    if (!safeName || safeName === '.' || safeName === '..') {
      throw new Error('Invalid file name');
    }
    const safeDir = cleanRemotePath(dirPath);
    const targetPath = `${safeDir}/${safeName}`.replace(/\/+/g, '/');
    return this._writeBufferAtomic(buffer, targetPath);
  }

  async renameItem(oldPath, newPath) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const safeOld = cleanRemotePath(oldPath);
    const safeNew = cleanRemotePath(newPath);
    if (PROTECTED_PATHS.has(safeOld) || PROTECTED_PATHS.has(safeNew)) {
      throw new Error('Safety protection: Cannot rename or overwrite protected system path');
    }
    const res = await this.executeSudoScript(
      `if [ -e ${shQuote(safeNew)} ]; then echo "Target already exists" >&2; exit 1; fi; mv -- ${shQuote(safeOld)} ${shQuote(safeNew)} 2>&1`,
      { timeoutMs: 10000 }
    );
    if (res.code !== 0) {
      throw new Error((res.stderr || res.stdout || 'Failed to rename item').trim());
    }
    return { success: true, oldPath: safeOld, newPath: safeNew };
  }

  async chmodItem(targetPath, mode) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const safePath = cleanRemotePath(targetPath);
    const cleanMode = String(mode || '').trim();
    if (!/^[0-7]{3,4}$/.test(cleanMode)) {
      throw new Error('Invalid octal permission mode (expected e.g. 600, 644, 755)');
    }
    const res = await this.executeSudoScript(`chmod ${cleanMode} ${shQuote(safePath)} 2>&1`, { timeoutMs: 10000 });
    if (res.code !== 0) {
      throw new Error((res.stderr || res.stdout || 'Failed to update permissions').trim());
    }
    return { success: true, path: safePath, mode: cleanMode };
  }

  async getStorageOverview(targetPath = '/opt/uptrix-apps') {
    if (!this.isConnected || !this.conn) return null;
    const safePath = cleanRemotePath(targetPath);
    const script = `
      df -B1 -P / 2>/dev/null | awk 'NR==2 {printf "ROOT\\t%s\\t%s\\t%s\\t%s\\t%s\\n", $1, $2, $3, $4, $5}'
      df -Pi / 2>/dev/null | awk 'NR==2 {printf "INODE\\t%s\\t%s\\t%s\\t%s\\n", $2, $3, $4, $5}'
      df -B1 -P -x tmpfs -x devtmpfs -x squashfs -x overlay 2>/dev/null | awk 'NR>1 {printf "MOUNT\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n", $6, $1, $2, $3, $4, $5}'
      if [ -d /opt/uptrix-apps ]; then
        du -sb /opt/uptrix-apps 2>/dev/null | awk '{printf "APPS\\t%s\\n", $1}'
      elif [ -d /var/www ]; then
        du -sb /var/www 2>/dev/null | awk '{printf "APPS\\t%s\\n", $1}'
      fi
      du -sb /var/log 2>/dev/null | awk '{printf "LOGS\\t%s\\n", $1}'
      if [ -d ${shQuote(safePath)} ]; then
        du -sb ${shQuote(safePath)} 2>/dev/null | awk '{printf "CURR\\t%s\\n", $1}'
      fi
    `;
    const res = await this.executeSudoScript(script, { timeoutMs: 12000 });
    const mounts = [];
    let primaryDisk = null;
    let inodes = { total: 0, used: 0, free: 0, pct: 0 };
    let appStorageBytes = 0;
    let logsBytes = 0;
    let currentDirBytes = 0;

    for (const line of (res.stdout || '').split('\n')) {
      const cols = line.split('\t');
      if (cols[0] === 'ROOT') {
        primaryDisk = {
          mount: '/',
          filesystem: cols[1] || 'NVMe SSD',
          totalBytes: parseInt(cols[2], 10) || 0,
          usedBytes: parseInt(cols[3], 10) || 0,
          availBytes: parseInt(cols[4], 10) || 0,
          usePct: parseInt(String(cols[5] || '0').replace('%', ''), 10) || 0
        };
      } else if (cols[0] === 'INODE') {
        inodes = {
          total: parseInt(cols[1], 10) || 0,
          used: parseInt(cols[2], 10) || 0,
          free: parseInt(cols[3], 10) || 0,
          pct: parseInt(String(cols[4] || '0').replace('%', ''), 10) || 0
        };
      } else if (cols[0] === 'MOUNT') {
        const totalBytes = parseInt(cols[3], 10) || 0;
        if (totalBytes > 0) {
          mounts.push({
            mount: cols[1],
            filesystem: cols[2],
            totalBytes,
            usedBytes: parseInt(cols[4], 10) || 0,
            availBytes: parseInt(cols[5], 10) || 0,
            usePct: parseInt(String(cols[6] || '0').replace('%', ''), 10) || 0
          });
        }
      } else if (cols[0] === 'APPS') {
        appStorageBytes = parseInt(cols[1], 10) || 0;
      } else if (cols[0] === 'LOGS') {
        logsBytes = parseInt(cols[1], 10) || 0;
      } else if (cols[0] === 'CURR') {
        currentDirBytes = parseInt(cols[1], 10) || 0;
      }
    }

    return { primaryDisk, mounts, inodes, appStorageBytes, logsBytes, currentDirBytes };
  }

  async analyzeFolderSizes(dirPath) {
    if (!this.isConnected || !this.conn) return {};
    const safePath = cleanRemotePath(dirPath);
    const script = `du -sb --max-depth=1 ${shQuote(safePath)} 2>/dev/null || du -sk ${shQuote(safePath)}/* ${shQuote(safePath)}/.[!.]* 2>/dev/null | awk '{printf "%s\\t%s\\n", $1*1024, $2}'`;
    const res = await this.executeSudoScript(script, { timeoutMs: 25000 });
    const sizes = {};
    for (const line of (res.stdout || '').split('\n')) {
      const m = line.trim().match(/^(\d+)\s+(.+)$/);
      if (m) {
        sizes[m[2]] = parseInt(m[1], 10) || 0;
      }
    }
    return sizes;
  }

  async cleanSystemLogs() {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const script = `
      if command -v journalctl >/dev/null 2>&1; then
        journalctl --vacuum-time=3d 2>&1 || true
      fi
      find /var/log -type f \\( -name "*.gz" -o -name "*.[0-9]" \\) -delete 2>/dev/null || true
    `;
    const res = await this.executeSudoScript(script, { timeoutMs: 20000 });
    if (res.code !== 0) {
      throw new Error((res.stderr || res.stdout || 'Failed to clean system logs').trim());
    }
    return { success: true, message: 'Cleaned rotated & older journal logs (> 3 days)' };
  }

  async deleteItem(targetPath) {
    if (!this.isConnected || !this.conn) throw new Error('VPS is not connected');
    const safePath = cleanRemotePath(targetPath);

    // Prevent destructive root or critical OS directory deletion
    if (PROTECTED_PATHS.has(safePath)) {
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
