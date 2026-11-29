// Realistic Linux VPS Simulator for preview & immediate interactive testing

class VPSSimulator {
  constructor() {
    this.osInfo = {
      hostname: 'uptrix-vps-primary',
      distro: 'Ubuntu 24.04 LTS (Noble Numbat)',
      kernel: 'Linux 6.8.0-31-generic x86_64',
      uptime: 'up 14 days, 3 hours, 22 mins',
      cpuCores: 4
    };

    this.testServers = [
      {
        id: 'c71f9a2b84c1',
        name: 'uptrix-test-ubuntu',
        image: 'ubuntu:24.04',
        status: 'Up 4 hours',
        state: 'running',
        ports: '8080->80/tcp',
        created: '4 hours ago',
        isUptrix: true
      },
      {
        id: 'a89d31e7f012',
        name: 'uptrix-test-node20',
        image: 'node:20-bullseye-slim',
        status: 'Up 1 day',
        state: 'running',
        ports: '3000->3000/tcp',
        created: '1 day ago',
        isUptrix: true
      },
      {
        id: 'b45c22f189e3',
        name: 'uptrix-test-alpine',
        image: 'alpine:latest',
        status: 'Exited (0) 2 hours ago',
        state: 'exited',
        ports: 'none',
        created: '2 days ago',
        isUptrix: true
      }
    ];

    this.processes = [
      { pid: '1', user: 'root', cpu: 0.1, mem: 0.3, command: 'systemd', args: '/sbin/init splash' },
      { pid: '412', user: 'root', cpu: 1.4, mem: 2.1, command: 'dockerd', args: '/usr/bin/dockerd -H fd://' },
      { pid: '891', user: 'www-data', cpu: 2.8, mem: 3.5, command: 'nginx', args: 'nginx: worker process' },
      { pid: '1240', user: 'node', cpu: 4.2, mem: 8.4, command: 'node', args: '/var/www/uptrix-api/dist/server.js' },
      { pid: '1580', user: 'postgres', cpu: 1.1, mem: 6.2, command: 'postgres', args: 'postgres: checkpointer' },
      { pid: '2041', user: 'root', cpu: 0.2, mem: 1.0, command: 'sshd', args: 'sshd: /usr/sbin/sshd -D' },
      { pid: '3109', user: 'redis', cpu: 0.5, mem: 1.8, command: 'redis-server', args: '/etc/redis/redis.conf' }
    ];

    this.services = [
      { name: 'nginx', status: 'active' },
      { name: 'docker', status: 'active' },
      { name: 'sshd', status: 'active' },
      { name: 'ufw', status: 'active' },
      { name: 'pm2', status: 'active' },
      { name: 'mysql', status: 'inactive' },
      { name: 'postgresql', status: 'active' },
      { name: 'cron', status: 'active' }
    ];

    this.files = [
      { name: 'app.js', isDir: false, permissions: '-rw-r--r--', owner: 'www-data', size: '4.2 KB', modified: '2026-10-01 14:20', path: '/var/www/app.js' },
      { name: 'package.json', isDir: false, permissions: '-rw-r--r--', owner: 'www-data', size: '1.1 KB', modified: '2026-10-01 14:15', path: '/var/www/package.json' },
      { name: 'docker-compose.yml', isDir: false, permissions: '-rw-r--r--', owner: 'root', size: '890 B', modified: '2026-09-28 09:30', path: '/var/www/docker-compose.yml' },
      { name: 'nginx.conf', isDir: false, permissions: '-rw-r--r--', owner: 'root', size: '2.4 KB', modified: '2026-09-29 11:10', path: '/var/www/nginx.conf' },
      { name: 'logs', isDir: true, permissions: 'drwxr-xr-x', owner: 'www-data', size: '4.0 KB', modified: '2026-10-02 18:00', path: '/var/www/logs' },
      { name: '.env', isDir: false, permissions: '-rw-------', owner: 'root', size: '320 B', modified: '2026-09-30 08:45', path: '/var/www/.env' }
    ];

    this.firewall = {
      active: true,
      defaultIncoming: 'deny',
      defaultOutgoing: 'allow',
      rules: [
        { number: 1, to: '22/tcp', action: 'ALLOW IN', from: 'Anywhere', comment: 'OpenSSH Remote Access', isV6: false },
        { number: 2, to: '80/tcp', action: 'ALLOW IN', from: 'Anywhere', comment: 'Nginx HTTP Edge', isV6: false },
        { number: 3, to: '443/tcp', action: 'ALLOW IN', from: 'Anywhere', comment: 'Nginx HTTPS SSL', isV6: false },
        { number: 4, to: '5432/tcp', action: 'ALLOW IN', from: '198.51.100.0/24', comment: 'PostgreSQL Trusted Subnet', isV6: false },
        { number: 5, to: '22/tcp (v6)', action: 'ALLOW IN', from: 'Anywhere (v6)', comment: 'OpenSSH IPv6', isV6: true }
      ]
    };

    this.sslCertificates = [
      {
        name: 'uptrix.io',
        domains: ['uptrix.io', 'www.uptrix.io'],
        primaryDomain: 'uptrix.io',
        serialNumber: '57a0de950fae1471ace6037cf8d02e975bd',
        keyType: 'ECDSA',
        expiryDate: '2026-12-30 04:10:55+00:00',
        validity: 'VALID: 85 days',
        daysRemaining: 85,
        isExpired: false,
        certPath: '/etc/letsencrypt/live/uptrix.io/fullchain.pem',
        keyPath: '/etc/letsencrypt/live/uptrix.io/privkey.pem',
        issuer: "Let's Encrypt",
        hasHttps: true
      },
      {
        name: 'api.uptrix.io',
        domains: ['api.uptrix.io'],
        primaryDomain: 'api.uptrix.io',
        serialNumber: '588d729904c362740a9a4e3b18d256b2f19',
        keyType: 'ECDSA',
        expiryDate: '2027-01-02 03:43:53+00:00',
        validity: 'VALID: 88 days',
        daysRemaining: 88,
        isExpired: false,
        certPath: '/etc/letsencrypt/live/api.uptrix.io/fullchain.pem',
        keyPath: '/etc/letsencrypt/live/api.uptrix.io/privkey.pem',
        issuer: "Let's Encrypt",
        hasHttps: true
      },
      {
        name: 'preview.dev',
        domains: ['preview.dev'],
        primaryDomain: 'preview.dev',
        serialNumber: '6efae723804f7cd810a7bc1df2952c91757',
        keyType: 'ECDSA',
        expiryDate: '2026-10-14 00:00:00+00:00',
        validity: 'VALID: 8 days',
        daysRemaining: 8,
        isExpired: false,
        certPath: '/etc/letsencrypt/live/preview.dev/fullchain.pem',
        keyPath: '/etc/letsencrypt/live/preview.dev/privkey.pem',
        issuer: "Let's Encrypt",
        hasHttps: true
      }
    ];

    this.discoveredDomains = [
      { domain: 'uptrix.io', hasSsl: true, certName: 'uptrix.io', daysRemaining: 85, status: 'active' },
      { domain: 'api.uptrix.io', hasSsl: true, certName: 'api.uptrix.io', daysRemaining: 88, status: 'active' },
      { domain: 'preview.dev', hasSsl: true, certName: 'preview.dev', daysRemaining: 8, status: 'expiring_soon' },
      { domain: 'demo.localapp.io', hasSsl: false, certName: null, daysRemaining: null, status: 'unsecured' }
    ];
  }

  getMetrics() {
    const time = Date.now();
    // Smooth sinusoidal wave with random noise for realistic telemetry
    const cpuBase = 22 + Math.sin(time / 8000) * 12 + (Math.random() * 4 - 2);
    const cpuPct = Math.max(5, Math.min(95, Math.round(cpuBase)));
    const memUsed = 1840 + Math.floor(Math.sin(time / 15000) * 120 + Math.random() * 50);
    const memTotal = 4096;

    return {
      timestamp: time,
      cpu: {
        usagePercent: cpuPct,
        cores: this.osInfo.cpuCores,
        perCore: [
          { core: 0, usagePercent: Math.max(3, Math.min(98, Math.round(cpuBase + 4))) },
          { core: 1, usagePercent: Math.max(3, Math.min(98, Math.round(cpuBase - 3))) },
          { core: 2, usagePercent: Math.max(3, Math.min(98, Math.round(cpuBase + 6))) },
          { core: 3, usagePercent: Math.max(3, Math.min(98, Math.round(cpuBase - 4))) }
        ]
      },
      memory: {
        totalMb: memTotal,
        usedMb: memUsed,
        freeMb: memTotal - memUsed,
        usagePercent: Math.round((memUsed / memTotal) * 100)
      },
      disk: {
        totalMb: 80000,
        usedMb: 24800,
        usagePercent: 31,
        breakdown: {
          systemMb: 14200,
          appsMb: 6100,
          dockerMb: 3100,
          logsMb: 1400,
          freeMb: 55200
        }
      },
      loadAvg: [
        +(0.45 + Math.sin(time / 20000) * 0.15).toFixed(2),
        +(0.40 + Math.sin(time / 40000) * 0.1).toFixed(2),
        0.35
      ],
      network: {
        rxKbps: +(420 + Math.sin(time / 5000) * 180 + Math.random() * 60).toFixed(1),
        txKbps: +(280 + Math.cos(time / 6000) * 110 + Math.random() * 45).toFixed(1),
        rxTotalGb: 48.2,
        txTotalGb: 62.7,
        activeConnections: 138 + Math.floor(Math.sin(time / 7000) * 14)
      },
      uptime: this.osInfo.uptime,
      daemons: [
        {
          id: 'nginx',
          name: 'Nginx Web Server',
          service: 'nginx',
          port: '80, 443',
          status: 'active',
          isListening: true,
          description: 'Edge reverse proxy & SSL gateway'
        },
        {
          id: 'postgresql',
          name: 'PostgreSQL Database',
          service: 'postgresql',
          port: '5432',
          status: 'active',
          isListening: true,
          description: 'Database engine & persistent store'
        },
        {
          id: 'docker',
          name: 'Docker Engine',
          service: 'docker',
          port: 'Socket / 2375',
          status: 'active',
          isListening: true,
          description: 'App container isolation sandbox'
        },
        {
          id: 'ssh',
          name: 'OpenSSH Daemon',
          service: 'ssh',
          port: '22',
          status: 'active',
          isListening: true,
          description: 'Encrypted SSH command link'
        }
      ],
      sessions: [
        { user: 'root', line: 'pts/0', loginTime: 'Today 18:30', from: '203.0.113.195' },
        { user: 'deployer', line: 'pts/1', loginTime: 'Today 20:15', from: '198.51.100.42' }
      ]
    };
  }

  createTestServer(params) {
    const id = Math.random().toString(16).substring(2, 14);
    const prefix = params.serverMode === 'prod' ? 'prod' : 'test';
    const name = `uptrix-${prefix}-${(params.name || 'server').toLowerCase().replace(/[^a-z0-9_-]/g, '')}`;
    const host = '203.0.113.10'; // documentation-only demo IP (RFC 5737)

    let dbConfig = null;
    let pgadminConfig = null;

    if (params.image?.includes('postgres')) {
      const user = params.postgresUser || 'postgres';
      const pass = params.postgresPassword || 'demo-password-1';
      const db = params.postgresDb || 'postgres';
      const port = 5432;
      const databaseUrl = `postgresql://${user}:${pass}@${host}:5432/${db}`;
      const envSnippet = `DB_HOST=${host}\nDB_NAME=${db}\nDB_PASSWORD=${pass}\nDB_PORT=5432\nDB_USER=${user}\nDATABASE_URL=${databaseUrl}`;

      dbConfig = {
        DB_HOST: host,
        DB_NAME: db,
        DB_PASSWORD: pass,
        DB_PORT: '5432',
        DB_USER: user,
        DATABASE_URL: databaseUrl,
        envSnippet
      };
    }

    if (params.image?.includes('pgadmin')) {
      const email = params.pgadminEmail || 'admin@uptrix.internal';
      const pass = params.pgadminPassword || 'demo-password-2';
      const port = params.portHost || 5050;
      const url = `http://${host}:${port}`;
      pgadminConfig = {
        url,
        email,
        password: pass,
        envSnippet: `PGADMIN_URL=${url}\nPGADMIN_DEFAULT_EMAIL=${email}\nPGADMIN_DEFAULT_PASSWORD=${pass}`
      };
    }

    const newServer = {
      id,
      name,
      image: params.image || 'postgres:16-alpine',
      status: 'Up Less than a minute',
      state: 'running',
      ports: params.image?.includes('postgres') ? '0.0.0.0:5432->5432/tcp' : (params.portHost ? `${params.portHost}->${params.portContainer || 80}/tcp` : 'none'),
      created: 'Just now',
      isUptrix: true,
      isProd: params.serverMode === 'prod',
      serverMode: params.serverMode || 'prod',
      pgadminEmail: params.pgadminEmail,
      pgadminPassword: params.pgadminPassword,
      dbConfig,
      pgadminConfig
    };
    this.testServers.unshift(newServer);
    return newServer;
  }

  containerAction(id, action) {
    const item = this.testServers.find(s => s.id === id || s.name === id);
    if (!item) throw new Error('Container not found');

    if (action === 'start') {
      item.state = 'running';
      item.status = 'Up Just now';
    } else if (action === 'stop') {
      item.state = 'exited';
      item.status = 'Exited (0) Just now';
    } else if (action === 'restart') {
      item.state = 'running';
      item.status = 'Restarted just now';
    } else if (action === 'delete') {
      const idx = this.testServers.indexOf(item);
      this.testServers.splice(idx, 1);
    }
    return { success: true };
  }

  executeCommand(cmd) {
    const c = cmd.trim();
    if (c === 'ls' || c === 'ls -la') {
      return 'drwxr-xr-x 4 root root 4096 Oct  2 12:00 .\ndrwxr-xr-x 3 root root 4096 Oct  1 10:00 ..\n-rw-r--r-- 1 root root  420 Oct  2 12:05 app.js\n-rw-r--r-- 1 root root 1120 Oct  2 12:00 package.json\n-rw-r--r-- 1 root root  890 Sep 28 09:30 docker-compose.yml';
    }
    if (c === 'pwd') return '/var/www';
    if (c === 'whoami') return 'root';
    if (c === 'uname -a') return this.osInfo.kernel;
    if (c === 'uptime') return ` 10:25:00 up 14 days,  3:22,  1 user,  load average: 0.42, 0.38, 0.35`;
    if (c === 'free -m') {
      return `               total        used        free      shared  buff/cache   available\nMem:            4096        1840        1250          48        1006        2208\nSwap:           2048         120        1928`;
    }
    if (c === 'docker ps') {
      return `CONTAINER ID   IMAGE          COMMAND                  CREATED         STATUS         PORTS\nc71f9a2b84c1   ubuntu:24.04   "tail -f /dev/null"      4 hours ago     Up 4 hours     0.0.0.0:8080->80/tcp\na89d31e7f012   node:20-slim   "tail -f /dev/null"      1 day ago       Up 1 day       0.0.0.0:3000->3000/tcp`;
    }
    if (c.startsWith('cat app.js')) {
      return `import express from 'express';\nconst app = express();\napp.get('/', (req, res) => res.json({ status: 'live', vps: 'ubuntu-24.04' }));\napp.listen(3000, () => console.log('Server running on 3000'));`;
    }
    return `[simulated-bash] ${c}: executed successfully with exit code 0`;
  }

  getFirewallInfo() {
    return {
      active: this.firewall.active,
      status: this.firewall.active ? 'active' : 'inactive',
      defaultIncoming: this.firewall.defaultIncoming,
      defaultOutgoing: this.firewall.defaultOutgoing,
      rules: this.firewall.rules,
      listeningPorts: [
        { port: 22, host: '0.0.0.0', process: 'sshd', pid: '1042', isPublic: true, isLocalhost: false, isProtected: true },
        { port: 80, host: '0.0.0.0', process: 'nginx', pid: '2050', isPublic: true, isLocalhost: false, isProtected: true },
        { port: 443, host: '0.0.0.0', process: 'nginx', pid: '2050', isPublic: true, isLocalhost: false, isProtected: true },
        { port: 5432, host: '0.0.0.0', process: 'postgres', pid: '3104', isPublic: true, isLocalhost: false, isProtected: true },
        { port: 6379, host: '127.0.0.1', process: 'redis-server', pid: '4012', isPublic: false, isLocalhost: true, isProtected: true },
        { port: 3000, host: '127.0.0.1', process: 'node', pid: '5110', isPublic: false, isLocalhost: true, isProtected: true }
      ],
      securityAudit: {
        ufwEnforced: this.firewall.active,
        sshRootLogin: 'Key-Only (Safe)',
        sshPasswordAuth: 'Disabled (Key-Only)',
        fail2banActive: true,
        publicDatabases: [],
        overallScore: this.firewall.active ? 95 : 60
      }
    };
  }

  toggleFirewall(enable) {
    this.firewall.active = !!enable;
    return { success: true };
  }

  addFirewallRule({ port, proto = 'tcp', action = 'allow', from = 'Anywhere', comment = '' }) {
    const nextNum = (this.firewall.rules[this.firewall.rules.length - 1]?.number || 0) + 1;
    const rule = {
      number: nextNum,
      to: `${port}/${proto}`,
      action: `${action.toUpperCase()} IN`,
      from: from || 'Anywhere',
      comment: comment || '',
      isV6: false
    };
    this.firewall.rules.push(rule);
    return { success: true, message: `Rule #${nextNum} added` };
  }

  deleteFirewallRule(number) {
    const num = parseInt(number, 10);
    this.firewall.rules = this.firewall.rules.filter(r => r.number !== num);
    return { success: true };
  }

  reloadFirewall() {
    return { success: true, message: 'Firewall rules reloaded' };
  }

  getSslInfo() {
    let validCerts = 0;
    let expiringSoon = 0;
    let expiredCerts = 0;

    for (const c of this.sslCertificates) {
      if (c.isExpired) expiredCerts++;
      else if (c.daysRemaining <= 14) {
        expiringSoon++;
        validCerts++;
      } else {
        validCerts++;
      }
    }

    return {
      certbotInstalled: true,
      nginxInstalled: true,
      autoRenewActive: true,
      certificates: this.sslCertificates,
      domains: this.discoveredDomains,
      stats: {
        totalCerts: this.sslCertificates.length,
        validCerts,
        expiringSoon,
        expiredCerts,
        totalDomains: this.discoveredDomains.length,
        securedDomains: this.discoveredDomains.filter((d) => d.hasSsl).length
      }
    };
  }

  issueCertificate({ domain, email, forceRedirect = true }) {
    const cleanDomain = String(domain || '').trim().toLowerCase();
    const existing = this.sslCertificates.find((c) => c.primaryDomain === cleanDomain);

    if (existing) {
      existing.daysRemaining = 90;
      existing.expiryDate = new Date(Date.now() + 90 * 86400000).toISOString().replace('T', ' ').slice(0, 19) + '+00:00';
      existing.isExpired = false;
      existing.hasHttps = true;
    } else {
      const newCert = {
        name: cleanDomain,
        domains: [cleanDomain],
        primaryDomain: cleanDomain,
        serialNumber: Math.random().toString(16).slice(2, 14),
        keyType: 'ECDSA',
        expiryDate: new Date(Date.now() + 90 * 86400000).toISOString().replace('T', ' ').slice(0, 19) + '+00:00',
        validity: 'VALID: 90 days',
        daysRemaining: 90,
        isExpired: false,
        certPath: `/etc/letsencrypt/live/${cleanDomain}/fullchain.pem`,
        keyPath: `/etc/letsencrypt/live/${cleanDomain}/privkey.pem`,
        issuer: "Let's Encrypt",
        hasHttps: true
      };
      this.sslCertificates.unshift(newCert);

      const domIndex = this.discoveredDomains.findIndex((d) => d.domain === cleanDomain);
      if (domIndex >= 0) {
        this.discoveredDomains[domIndex].hasSsl = true;
        this.discoveredDomains[domIndex].certName = cleanDomain;
        this.discoveredDomains[domIndex].daysRemaining = 90;
        this.discoveredDomains[domIndex].status = 'active';
      } else {
        this.discoveredDomains.push({
          domain: cleanDomain,
          hasSsl: true,
          certName: cleanDomain,
          daysRemaining: 90,
          status: 'active'
        });
      }
    }

    return {
      success: true,
      domain: cleanDomain,
      message: `SSL certificate issued and HTTPS configured for ${cleanDomain}`
    };
  }

  renewCertificate(certName = null) {
    if (certName) {
      const cert = this.sslCertificates.find((c) => c.name === certName);
      if (cert) {
        cert.daysRemaining = 90;
        cert.isExpired = false;
        cert.validity = 'VALID: 90 days';
      }
    } else {
      for (const c of this.sslCertificates) {
        c.daysRemaining = 90;
        c.isExpired = false;
        c.validity = 'VALID: 90 days';
      }
    }
    return { success: true, message: 'Simulated certificates renewed.' };
  }

  installCertbot() {
    return { success: true, message: 'Certbot and Nginx plugin ready.' };
  }

  testDomainDns(domain) {
    return { success: true, passed: true, output: `Domain ${domain} points successfully to server IP.` };
  }

  deleteCertificate(certName) {
    const cleanName = String(certName || '').trim().toLowerCase();
    this.sslCertificates = this.sslCertificates.filter((c) => c.name !== cleanName && c.primaryDomain !== cleanName);
    for (const d of this.discoveredDomains) {
      if (d.certName === cleanName || d.domain === cleanName) {
        d.hasSsl = false;
        d.certName = null;
        d.daysRemaining = null;
        d.status = 'unsecured';
      }
    }
    return {
      success: true,
      message: `SSL certificate for "${cleanName}" deleted successfully.`
    };
  }

  deleteHostDomain(domain) {
    const cleanDomain = String(domain || '').trim().toLowerCase();
    this.discoveredDomains = this.discoveredDomains.filter((d) => d.domain !== cleanDomain);
    this.sslCertificates = this.sslCertificates.filter((c) => c.primaryDomain !== cleanDomain && c.name !== cleanDomain);
    return {
      success: true,
      domain: cleanDomain,
      message: `Domain configuration for "${cleanDomain}" deleted successfully.`
    };
  }
}

export const simulator = new VPSSimulator();

