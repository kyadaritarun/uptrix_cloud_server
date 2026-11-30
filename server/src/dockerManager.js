import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { sshManager, shQuote } from './sshManager.js';
import crypto from 'crypto';
import { config } from './config.js';
import { db } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const metaFilePath = path.join(__dirname, '../data/containers_meta.json');

const randomPassword = () => crypto.randomBytes(18).toString('base64url');

class DockerManager {
  constructor() {
    this._metaCache = null;
    this._initDb();
  }

  async _initDb() {
    if (!db.isConfigured()) return;
    try {
      const fromDb = await db.getSetting('containers_meta');
      if (fromDb && typeof fromDb === 'object') {
        this._metaCache = fromDb;
      }
    } catch (e) {
      console.warn('[PostgreSQL] Could not load containers_meta:', e.message);
    }
  }

  loadMeta() {
    if (this._metaCache) return this._metaCache;
    try {
      if (fs.existsSync(metaFilePath)) {
        this._metaCache = JSON.parse(fs.readFileSync(metaFilePath, 'utf8'));
        return this._metaCache;
      }
    } catch (e) {
      console.error('Error loading containers_meta.json:', e);
    }
    return {};
  }

  async loadMetaAsync() {
    if (db.isConfigured()) {
      try {
        const fromDb = await db.getSetting('containers_meta');
        if (fromDb && typeof fromDb === 'object') {
          this._metaCache = fromDb;
          return this._metaCache;
        }
      } catch (e) {
        // fallback
      }
    }
    return this.loadMeta();
  }

  saveMeta(data) {
    this._metaCache = data;
    try {
      fs.mkdirSync(path.dirname(metaFilePath), { recursive: true });
      fs.writeFileSync(metaFilePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
      console.error('Error saving containers_meta.json:', e);
    }
    if (db.isConfigured()) {
      db.setSetting('containers_meta', data).catch((e) => {
        console.warn('[PostgreSQL] Could not save containers_meta:', e.message);
      });
    }
  }

  async saveMetaAsync(data) {
    this._metaCache = data;
    if (db.isConfigured()) {
      await db.setSetting('containers_meta', data).catch((e) => {
        console.warn('[PostgreSQL] Could not save containers_meta:', e.message);
      });
      return;
    }
    try {
      fs.mkdirSync(path.dirname(metaFilePath), { recursive: true });
      fs.writeFileSync(metaFilePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
      console.error('Error saving containers_meta.json:', e);
    }
  }

  async getHiddenDeployments() {
    const meta = await this.loadMetaAsync();
    const raw = meta?._hiddenDeployments;
    return Array.isArray(raw) ? raw.map((id) => String(id).trim()).filter(Boolean) : [];
  }

  async saveHiddenDeployments(hiddenIds = []) {
    const cleanIds = Array.from(new Set(hiddenIds.map((id) => String(id).trim()).filter(Boolean)));
    const meta = await this.loadMetaAsync();
    const next = meta && typeof meta === 'object' ? { ...meta } : {};
    next._hiddenDeployments = cleanIds;
    await this.saveMetaAsync(next);
    return cleanIds;
  }
  // Predefined ready-to-spin test & production server templates
  getTemplates() {
    return [
      {
        id: 'pgadmin-latest',
        name: 'pgAdmin 4 Web GUI',
        image: 'dpage/pgadmin4:latest',
        category: 'Database GUI',
        defaultPortHost: 5050,
        defaultPortContainer: 80,
        defaultCmd: '',
        desc: 'Official PostgreSQL Web GUI management platform.'
      },
      {
        id: 'postgres-16',
        name: 'PostgreSQL 16 Server',
        image: 'postgres:16-alpine',
        category: 'Database Server',
        defaultPortHost: 5432,
        defaultPortContainer: 5432,
        defaultCmd: '',
        desc: 'Production-ready PostgreSQL database engine.'
      }
    ];
  }

  async listTestServers() {
    if (!sshManager.isConnected) {
      return [];
    }

    try {
      const cmd = `docker ps -a --format '{"id":"{{.ID}}","name":"{{.Names}}","image":"{{.Image}}","status":"{{.Status}}","state":"{{.State}}","ports":"{{.Ports}}","created":"{{.CreatedAt}}"}'`;
      const res = await sshManager.executeSudoCommand(cmd);
      
      const lines = res.stdout.trim().split('\n').filter(Boolean);
      const containers = [];
      const meta = this.loadMeta();
      const host = sshManager.config?.host || 'localhost';

      for (const line of lines) {
        try {
          const item = JSON.parse(line);
          item.isUptrix = item.name.startsWith('uptrix-') || item.name.includes('test') || item.name.includes('pgadmin');
          item.isProd = item.name.includes('-prod-');

          // Retrieve saved metadata
          const saved = meta[item.name] || meta[item.id] || Object.values(meta).find(m => m?.id === item.id || m?.name === item.name);
          if (saved) {
            item.serverMode = saved.serverMode || (item.isProd ? 'prod' : 'test');
            item.dbConfig = saved.dbConfig || null;
            item.pgadminConfig = saved.pgadminConfig || null;
            if (saved.pgadminConfig) {
              item.pgadminEmail = saved.pgadminConfig.email;
              item.pgadminPassword = saved.pgadminConfig.password;
            }
          }

          // If not in meta but is postgres, provide fallback dbConfig
          if (!item.dbConfig && item.image.includes('postgres')) {
            const portMatch = item.ports ? item.ports.match(/(?:0\.0\.0\.0:)?(\d+)->/) : null;
            const port = portMatch ? portMatch[1] : '5432';
            const databaseUrl = `postgresql://postgres:<your-db-password>@${host}:${port}/postgres`;
            item.dbConfig = {
              DB_HOST: host,
              DB_NAME: 'postgres',
              DB_PASSWORD: '<your-db-password>',
              DB_PORT: port,
              DB_USER: 'postgres',
              DATABASE_URL: databaseUrl,
              envSnippet: `DB_HOST=${host}\nDB_NAME=postgres\nDB_PASSWORD=<your-db-password>\nDB_PORT=${port}\nDB_USER=postgres\nDATABASE_URL=${databaseUrl}`
            };
          }

          // If not in meta but is pgadmin, provide fallback pgadminConfig
          if (!item.pgadminConfig && item.image.includes('pgadmin')) {
            const portMatch = item.ports ? item.ports.match(/(?:0\.0\.0\.0:)?(\d+)->/) : null;
            const port = portMatch ? portMatch[1] : '5050';
            item.pgadminEmail = item.pgadminEmail || 'admin@uptrix.internal';
            item.pgadminPassword = item.pgadminPassword || '<your-pgadmin-password>';
            item.pgadminConfig = {
              url: `http://${host}:${port}`,
              email: item.pgadminEmail,
              password: item.pgadminPassword,
              envSnippet: `PGADMIN_URL=http://${host}:${port}\nPGADMIN_DEFAULT_EMAIL=${item.pgadminEmail}\nPGADMIN_DEFAULT_PASSWORD=${item.pgadminPassword}`
            };
          }

          containers.push(item);
        } catch (e) {
          // ignore malformed JSON lines
        }
      }

      // Also include managed PostgreSQL test/production servers stored in meta
      const seenIds = new Set(containers.map(c => c.id).concat(containers.map(c => c.name)));
      for (const [key, saved] of Object.entries(meta)) {
        if (!saved || typeof saved !== 'object' || Array.isArray(saved) || key.startsWith('_')) continue;
        if (saved.id && !seenIds.has(saved.id) && !seenIds.has(saved.name)) {
          seenIds.add(saved.id);
          if (saved.name) seenIds.add(saved.name);

          containers.push({
            id: saved.id,
            name: saved.name,
            image: saved.image || 'postgres:16-alpine',
            status: saved.status || 'Up (active) - Port 5432',
            state: saved.state || 'running',
            ports: '0.0.0.0:5432->5432/tcp',
            created: saved.created || new Date().toISOString(),
            isUptrix: true,
            isProd: saved.serverMode === 'prod',
            serverMode: saved.serverMode || 'prod',
            isPostgresNative: true,
            dbConfig: saved.dbConfig || null,
            pgadminConfig: saved.pgadminConfig || null
          });
        }
      }

      // If no servers are found in docker or meta, auto-discover existing databases on host
      if (containers.length === 0) {
        try {
          const isPgRunning = await this.isPortBusy(5432);
          if (isPgRunning) {
            const dbsRes = await sshManager.executeSudoCommand("sudo -u postgres psql -t -A -c \"SELECT datname, pg_get_userbyid(datdba) FROM pg_database WHERE datistemplate = false;\"");
            if (dbsRes.stdout) {
              const rows = dbsRes.stdout.trim().split('\n').filter(Boolean);
              for (const row of rows) {
                const [dbName, dbOwner] = row.split('|');
                if (!dbName || ['postgres'].includes(dbName)) continue;
                const isTest = dbName.toLowerCase().includes('test');
                const id = 'pg-' + (isTest ? 'test' : 'prod') + '-' + dbName.toLowerCase().replace(/[^a-z0-9]/g, '');
                const serverName = `uptrix-${isTest ? 'test' : 'prod'}-${dbName.toLowerCase().replace(/[^a-z0-9_-]/g, '')}`;
                const databaseUrl = `postgresql://${dbOwner || 'postgres'}:<your-db-password>@${host}:5432/${dbName}`;
                const item = {
                  id,
                  name: serverName,
                  image: 'postgres:16-alpine',
                  status: 'Up (active) - Port 5432',
                  state: 'running',
                  ports: '0.0.0.0:5432->5432/tcp',
                  created: new Date().toISOString(),
                  isUptrix: true,
                  isProd: !isTest,
                  serverMode: isTest ? 'test' : 'prod',
                  isPostgresNative: true,
                  dbConfig: {
                    DB_HOST: host,
                    DB_NAME: dbName,
                    DB_PASSWORD: '<your-db-password>',
                    DB_PORT: '5432',
                    DB_USER: dbOwner || 'postgres',
                    DATABASE_URL: databaseUrl,
                    envSnippet: `DB_HOST=${host}\nDB_NAME=${dbName}\nDB_PASSWORD=<your-db-password>\nDB_PORT=5432\nDB_USER=${dbOwner || 'postgres'}\nDATABASE_URL=${databaseUrl}`
                  }
                };
                containers.push(item);
                meta[id] = item;
                meta[serverName] = item;
              }
              if (containers.length > 0) {
                this.saveMeta(meta);
              }
            }
          }
        } catch (e) {
          // ignore error during discovery
        }
      }

      return containers;
    } catch (err) {
      console.error('Docker ps error:', err);
      return [];
    }
  }

  async isPortBusy(port) {
    if (!sshManager.isConnected) return false;
    try {
      const res = await sshManager.executeSudoCommand(`ss -tulpn | grep -w ':${port}'`);
      return Boolean(res.stdout && res.stdout.trim());
    } catch (e) {
      return false;
    }
  }

  async findNextFreePort(startPort) {
    if (!sshManager.isConnected) return startPort;
    let port = parseInt(startPort, 10);
    for (let i = 0; i < 50; i++) {
      const isBusy = await this.isPortBusy(port);
      if (!isBusy) {
        return port;
      }
      port++;
    }
    return startPort;
  }

  async createTestServer(params) {
    if (!sshManager.isConnected) {
      throw new Error('VPS is not connected');
    }

    const {
      name,
      image,
      serverMode = 'test', // 'test' or 'prod'
      memory = '512m',
      cpus = '1.0',
      portHost,
      portContainer,
      pgadminEmail,
      pgadminPassword,
      postgresUser,
      postgresPassword,
      postgresDb,
      envVars,
      cmd
    } = params;

    // Everything below ends up in a shell command: validate it first.
    if (!/^[a-z0-9][a-z0-9._\/:@-]{0,199}$/i.test(String(image || ''))) throw new Error('Invalid Docker image name');
    if (memory && !/^\d+(\.\d+)?[kmg]?$/i.test(String(memory))) throw new Error('Invalid memory limit (example: 512m)');
    if (cpus && !/^\d+(\.\d+)?$/.test(String(cpus))) throw new Error('Invalid CPU limit (example: 1.0)');
    for (const [label, v] of [['host port', portHost], ['container port', portContainer]]) {
      if (v !== undefined && v !== null && v !== '' && !(Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 65536)) {
        throw new Error(`Invalid ${label}`);
      }
    }
    if (serverMode && !['test', 'prod'].includes(serverMode)) throw new Error('Invalid server mode');
    const PASSWORD_RE = /^[A-Za-z0-9_.@%+=-]{8,128}$/;
    for (const [label, v] of [['Database password', postgresPassword], ['pgAdmin password', pgadminPassword]]) {
      if (v && !PASSWORD_RE.test(String(v))) {
        throw new Error(`${label} must be 8-128 characters using only letters, numbers and _ . @ % + = -`);
      }
    }
    if (pgadminEmail && !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(String(pgadminEmail))) {
      throw new Error('Invalid pgAdmin e-mail address');
    }
    // No guessable defaults: if the user left the password empty, generate a strong random one.
    const pgPass = postgresPassword || randomPassword();
    const pgAdminPass = pgadminPassword || randomPassword();

    const host = sshManager.config?.host || 'localhost';
    const prefix = serverMode === 'prod' ? 'prod' : 'test';
    const cleanName = (name || 'server').toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const safeName = `uptrix-${prefix}-${cleanName}-${Date.now().toString().slice(-4)}`;

    // For PostgreSQL databases, port is always 5432 ONLY
    if (image.includes('postgres')) {
      const finalPortHost = 5432;
      const finalPortContainer = 5432;
      const isNativePg = await this.isPortBusy(5432);

      if (isNativePg) {
        console.log(`⚡ PostgreSQL service detected on port 5432. Provisioning database on port 5432...`);
        const user = (postgresUser || 'postgres').replace(/[^a-zA-Z0-9_]/g, '');
        const pass = pgPass.replace(/'/g, "''");
        const db = (postgresDb || cleanName || 'postgres').replace(/[^a-zA-Z0-9_]/g, '');

        try {
          // 1. Ensure user exists with credentials
          if (user !== 'postgres') {
            await sshManager.executeSudoCommand(
              `sudo -u postgres psql -c "DO \\$\\$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${user}') THEN CREATE USER \\"${user}\\" WITH PASSWORD '${pass}'; ELSE ALTER USER \\"${user}\\" WITH PASSWORD '${pass}'; END IF; END \\$\\$;"`
            );
          } else if (postgresPassword) {
            await sshManager.executeSudoCommand(
              `sudo -u postgres psql -c "ALTER USER postgres WITH PASSWORD '${pass}';"`
            );
          }

          // 2. Ensure database exists
          await sshManager.executeSudoCommand(
            `sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname = '${db}'" | grep -q 1 || sudo -u postgres psql -c "CREATE DATABASE \\"${db}\\" OWNER \\"${user}\\\";"`
          );

          // 3. Grant privileges
          await sshManager.executeSudoCommand(
            `sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE \\"${db}\\" TO \\"${user}\\\";"`
          );

          // 4. Remote access is OFF unless you opt in with POSTGRES_REMOTE_CIDR (e.g. 203.0.113.7/32).
          // The previous behaviour opened PostgreSQL to the whole internet (0.0.0.0/0) - never do that.
          const cidr = config.postgresRemoteCidr;
          if (cidr && /^[0-9a-fA-F:.]+\/\d{1,3}$/.test(cidr) && cidr !== '0.0.0.0/0' && cidr !== '::/0') {
            const hbaPath = '/etc/postgresql/16/main/pg_hba.conf';
            const rule = `host    all             all             ${cidr}               scram-sha-256`;
            await sshManager.executeSudoScript(
              `grep -qF ${shQuote(rule)} ${hbaPath} || { printf '\n%s\n' ${shQuote(rule)} >> ${hbaPath}; sudo -u postgres psql -c 'SELECT pg_reload_conf();'; }`
            );
          } else {
            console.log('Remote PostgreSQL access left unchanged (set POSTGRES_REMOTE_CIDR to allow one specific IP/network).');
          }
        } catch (dbErr) {
          console.warn('PostgreSQL provisioning warning:', dbErr.message);
        }

        const databaseUrl = `postgresql://${user}:${pass}@${host}:5432/${db}`;
        const envSnippet = `DB_HOST=${host}\nDB_NAME=${db}\nDB_PASSWORD=${pass}\nDB_PORT=5432\nDB_USER=${user}\nDATABASE_URL=${databaseUrl}`;

        const dbConfig = {
          DB_HOST: host,
          DB_NAME: db,
          DB_PASSWORD: pass,
          DB_PORT: '5432',
          DB_USER: user,
          DATABASE_URL: databaseUrl,
          envSnippet
        };

        const containerId = 'pg-' + (serverMode === 'prod' ? 'prod' : 'test') + '-' + Date.now().toString(16).slice(-6);
        const meta = this.loadMeta();
        const metaEntry = {
          id: containerId,
          name: safeName,
          image: 'postgres:16-alpine',
          serverMode,
          isPostgresNative: true,
          status: 'Up (active) - Port 5432',
          state: 'running',
          ports: '0.0.0.0:5432->5432/tcp',
          portHost: 5432,
          portContainer: 5432,
          dbConfig,
          created: new Date().toISOString()
        };
        meta[safeName] = metaEntry;
        meta[containerId] = metaEntry;
        this.saveMeta(meta);

        return {
          success: true,
          id: containerId,
          name: safeName,
          image: 'postgres:16-alpine',
          serverMode,
          ports: '0.0.0.0:5432->5432/tcp',
          status: 'Up (active) - Port 5432',
          state: 'running',
          dbConfig
        };
      }
    }
    
    // Auto-detect and resolve host port collisions for non-postgres services (like pgAdmin Web GUI)
    let finalPortHost = portHost ? parseInt(portHost, 10) : null;
    let finalPortContainer = portContainer ? parseInt(portContainer, 10) : null;

    if (finalPortHost && !image.includes('postgres')) {
      const isBusy = await this.isPortBusy(finalPortHost);
      if (isBusy) {
        console.log(`⚠️ Port ${finalPortHost} is in use on VPS host. Auto-assigning next free port...`);
        finalPortHost = await this.findNextFreePort(finalPortHost);
        console.log(`✅ Auto-assigned port ${finalPortHost}`);
      }
    }

    let portArg = '';
    if (finalPortHost && finalPortContainer) {
      portArg = `-p ${finalPortHost}:${finalPortContainer}`;
    }

    const memArg = memory ? `-m ${memory}` : '';
    const cpuArg = cpus ? `--cpus=${shQuote(cpus)}` : '';

    const envFlags = [];
    let dbConfig = null;
    let pgadminConfig = null;

    // Specific configuration for pgAdmin 4
    if (image.includes('pgadmin')) {
      const email = pgadminEmail || 'admin@uptrix.internal';
      const pass = pgAdminPass;
      envFlags.push(`-e ${shQuote(`PGADMIN_DEFAULT_EMAIL=${email}`)}`);
      envFlags.push(`-e ${shQuote(`PGADMIN_DEFAULT_PASSWORD=${pass}`)}`);
      envFlags.push(`-e PGADMIN_LISTEN_PORT=80`);

      const port = finalPortHost || 5050;
      const url = `http://${host}:${port}`;
      pgadminConfig = {
        url,
        email,
        password: pass,
        envSnippet: `PGADMIN_URL=${url}\nPGADMIN_DEFAULT_EMAIL=${email}\nPGADMIN_DEFAULT_PASSWORD=${pass}`
      };
    } else if (image.includes('postgres')) {
      const user = postgresUser || 'postgres';
      const pass = pgPass;
      const db = postgresDb || 'postgres';
      const port = 5432;
      envFlags.push(`-e ${shQuote(`POSTGRES_USER=${user}`)}`);
      envFlags.push(`-e ${shQuote(`POSTGRES_PASSWORD=${pass}`)}`);
      envFlags.push(`-e ${shQuote(`POSTGRES_DB=${db}`)}`);

      const databaseUrl = `postgresql://${user}:${pass}@${host}:${port}/${db}`;
      const envSnippet = `DB_HOST=${host}\nDB_NAME=${db}\nDB_PASSWORD=${pass}\nDB_PORT=${port}\nDB_USER=${user}\nDATABASE_URL=${databaseUrl}`;

      dbConfig = {
        DB_HOST: host,
        DB_NAME: db,
        DB_PASSWORD: pass,
        DB_PORT: String(port),
        DB_USER: user,
        DATABASE_URL: databaseUrl,
        envSnippet
      };
    }

    if (envVars && typeof envVars === 'string') {
      const lines = envVars.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
      for (const line of lines) {
        if (!/^[A-Za-z_][A-Za-z0-9_]*=/.test(line)) throw new Error(`Invalid environment variable line: ${line.slice(0, 40)}`);
        envFlags.push(`-e ${shQuote(line)}`);
      }
    }

    const envArg = envFlags.join(' ');

    let commandArg = '';
    if (cmd && cmd.trim()) {
      commandArg = cmd.trim();
    } else {
      const isServiceImage = /postgres|mysql|mariadb|mongo|redis|nginx|apache|httpd|pgadmin|rabbitmq|memcached|caddy|vault|traefik/i.test(image);
      if (!isServiceImage) {
        if (
          image.startsWith('ubuntu') || 
          image.startsWith('debian') || 
          image === 'alpine' || 
          image.startsWith('alpine:') || 
          image.startsWith('node') || 
          image.startsWith('python')
        ) {
          commandArg = 'tail -f /dev/null';
        }
      }
    }

    const restartPolicy = serverMode === 'prod' ? 'always' : 'unless-stopped';

    const dockerCmd = `docker run -d --name ${safeName} --restart ${restartPolicy} ${memArg} ${cpuArg} ${portArg} ${envArg} ${image} ${commandArg}`.trim();

    const res = await sshManager.executeSudoCommand(dockerCmd);
    if (res.code !== 0) {
      throw new Error(res.stderr || 'Failed to start Docker container');
    }

    const containerId = res.stdout.trim().slice(0, 12);

    // Persist container metadata
    const meta = this.loadMeta();
    const metaEntry = {
      id: containerId,
      name: safeName,
      image,
      serverMode,
      ports: finalPortHost ? `${finalPortHost}->${finalPortContainer}` : 'none',
      portHost: finalPortHost,
      portContainer: finalPortContainer,
      dbConfig,
      pgadminConfig,
      created: new Date().toISOString()
    };
    meta[safeName] = metaEntry;
    meta[containerId] = metaEntry;
    this.saveMeta(meta);

    return {
      success: true,
      id: containerId,
      name: safeName,
      image,
      serverMode,
      ports: finalPortHost ? `${finalPortHost}->${finalPortContainer}` : 'none',
      dbConfig,
      pgadminConfig
    };
  }

  async containerAction(containerNameOrId, action) {
    if (!sshManager.isConnected) {
      throw new Error('VPS is not connected');
    }

    const safeId = containerNameOrId.replace(/[^a-zA-Z0-9_-]/g, '');
    const meta = this.loadMeta();
    const saved = meta[safeId] || meta[containerNameOrId] || Object.values(meta).find(m => m?.id === safeId || m?.name === containerNameOrId);

    // If this is a native PostgreSQL database instance
    if (saved?.isPostgresNative) {
      const dbName = saved.dbConfig?.DB_NAME;
      if (action === 'delete') {
        if (dbName && dbName !== 'postgres') {
          await sshManager.executeSudoCommand(`sudo -u postgres psql -c "DROP DATABASE IF EXISTS \\"${dbName}\\";"`);
        }
        delete meta[safeId];
        delete meta[containerNameOrId];
        for (const k of Object.keys(meta)) {
          if (meta[k]?.id === safeId || meta[k]?.name === containerNameOrId) {
            delete meta[k];
          }
        }
        this.saveMeta(meta);
        return { success: true, message: `Database ${dbName} deleted.` };
      }
      if (action === 'restart') {
        await sshManager.executeSudoCommand("sudo -u postgres psql -c 'SELECT pg_reload_conf();'");
        return { success: true, message: 'PostgreSQL configuration reloaded.' };
      }
      if (action === 'stop') {
        saved.state = 'stopped';
        saved.status = 'Stopped';
        this.saveMeta(meta);
        return { success: true, message: `Server ${saved.name} marked as stopped.` };
      }
      if (action === 'start') {
        saved.state = 'running';
        saved.status = 'Up (active) - Port 5432';
        this.saveMeta(meta);
        await sshManager.executeSudoCommand("sudo systemctl start postgresql");
        return { success: true, message: `Server ${saved.name} started on port 5432.` };
      }
      if (action === 'logs') {
        const res = await sshManager.executeSudoCommand("journalctl -u postgresql -n 50 --no-pager 2>/dev/null || tail -n 50 /var/log/postgresql/postgresql-16-main.log");
        return { success: true, output: res.stdout || res.stderr };
      }
    }

    let cmd = '';

    switch (action) {
      case 'start':
        cmd = `docker start ${safeId}`;
        break;
      case 'stop':
        cmd = `docker stop ${safeId}`;
        break;
      case 'restart':
        cmd = `docker restart ${safeId}`;
        break;
      case 'delete':
        cmd = `docker rm -f ${safeId}`;
        try {
          delete meta[safeId];
          delete meta[containerNameOrId];
          for (const k of Object.keys(meta)) {
            if (meta[k]?.id === safeId || meta[k]?.name === containerNameOrId) {
              delete meta[k];
            }
          }
          this.saveMeta(meta);
        } catch (e) {
          // ignore error
        }
        break;
      case 'logs':
        cmd = `docker logs --tail 100 ${safeId}`;
        break;
      default:
        throw new Error('Unknown docker action');
    }

    const res = await sshManager.executeSudoCommand(cmd);
    return {
      success: res.code === 0,
      output: res.stdout || res.stderr
    };
  }

  async getContainerStats(containerId) {
    if (!sshManager.isConnected) return null;
    const safeId = containerId.replace(/[^a-zA-Z0-9_-]/g, '');
    const cmd = `docker stats --no-stream --format '{"cpu":"{{.CPUPerc}}","mem":"{{.MemUsage}}","memPerc":"{{.MemPerc}}","netIO":"{{.NetIO}}"}' ${safeId}`;
    try {
      const res = await sshManager.executeSudoCommand(cmd);
      return JSON.parse(res.stdout.trim());
    } catch (e) {
      return null;
    }
  }
}

export const dockerManager = new DockerManager();
