import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;

class Database {
  constructor() {
    this.pool = null;
    this.isReady = false;
    this._initPromise = null;

    if (config.db?.host && config.db?.database && config.db?.user) {
      this.pool = new Pool({
        host: config.db.host,
        port: config.db.port || 5432,
        database: config.db.database,
        user: config.db.user,
        password: String(config.db.password || ''),
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 8000
      });

      this.pool.on('error', (err) => {
        console.error('⚠️ [PostgreSQL] Unexpected client error on idle connection:', err.message);
      });
    }
  }

  isConfigured() {
    return Boolean(this.pool);
  }

  async init() {
    if (!this.pool) {
      console.log('ℹ️ [PostgreSQL] Database not configured, running without PostgreSQL persistence.');
      return false;
    }
    if (this.isReady) return true;
    if (this._initPromise) return this._initPromise;

    this._initPromise = (async () => {
      try {
        const client = await this.pool.connect();
        try {
          await client.query(`
            CREATE TABLE IF NOT EXISTS deployments (
              id VARCHAR(100) PRIMARY KEY,
              name VARCHAR(100) UNIQUE NOT NULL,
              data JSONB NOT NULL,
              created_at TIMESTAMPTZ DEFAULT NOW(),
              updated_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS system_settings (
              key VARCHAR(100) PRIMARY KEY,
              value JSONB NOT NULL,
              updated_at TIMESTAMPTZ DEFAULT NOW()
            );
          `);
          this.isReady = true;
          console.log(`✅ [PostgreSQL] Connected and schema ready (${config.db.database} on ${config.db.host})`);
          return true;
        } finally {
          client.release();
        }
      } catch (err) {
        console.error('❌ [PostgreSQL] Connection / Init error:', err.message);
        this.isReady = false;
        return false;
      } finally {
        this._initPromise = null;
      }
    })();

    return this._initPromise;
  }

  // --- Deployments ---
  async getAllDeployments() {
    if (!this.pool) return null;
    try {
      await this.init();
      if (!this.isReady) return null;
      const res = await this.pool.query('SELECT data FROM deployments ORDER BY updated_at DESC');
      return res.rows.map(r => r.data);
    } catch (err) {
      console.error('⚠️ [PostgreSQL] Failed to fetch deployments:', err.message);
      return null;
    }
  }

  async saveDeployment(dep) {
    if (!this.pool || !dep || !dep.name) return false;
    try {
      await this.init();
      if (!this.isReady) return false;
      const id = dep.id || `dep-${Math.random().toString(36).slice(2, 10)}`;
      await this.pool.query(`
        INSERT INTO deployments (id, name, data, updated_at)
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (name) DO UPDATE
        SET id = EXCLUDED.id, data = EXCLUDED.data, updated_at = NOW();
      `, [id, dep.name, JSON.stringify(dep)]);
      return true;
    } catch (err) {
      console.error(`⚠️ [PostgreSQL] Failed to save deployment ${dep.name}:`, err.message);
      return false;
    }
  }

  async saveDeployments(list) {
    if (!this.pool || !Array.isArray(list)) return false;
    try {
      await this.init();
      if (!this.isReady) return false;
      for (const dep of list) {
        if (!dep || !dep.name) continue;
        await this.saveDeployment(dep);
      }
      return true;
    } catch (err) {
      console.error('⚠️ [PostgreSQL] Failed to save multiple deployments:', err.message);
      return false;
    }
  }

  async deleteDeployment(id) {
    if (!this.pool || !id) return false;
    try {
      await this.init();
      if (!this.isReady) return false;
      await this.pool.query('DELETE FROM deployments WHERE id = $1', [id]);
      return true;
    } catch (err) {
      console.error(`⚠️ [PostgreSQL] Failed to delete deployment ${id}:`, err.message);
      return false;
    }
  }

  // --- System Settings (containers_meta, notes, 2fa) ---
  async getSetting(key, fallback = null) {
    if (!this.pool || !key) return fallback;
    try {
      await this.init();
      if (!this.isReady) return fallback;
      const res = await this.pool.query('SELECT value FROM system_settings WHERE key = $1', [key]);
      if (res.rows.length === 0) return fallback;
      return res.rows[0].value;
    } catch (err) {
      console.error(`⚠️ [PostgreSQL] Failed to get setting "${key}":`, err.message);
      return fallback;
    }
  }

  async setSetting(key, value) {
    if (!this.pool || !key) return false;
    try {
      await this.init();
      if (!this.isReady) return false;
      await this.pool.query(`
        INSERT INTO system_settings (key, value, updated_at)
        VALUES ($1, $2, NOW())
        ON CONFLICT (key) DO UPDATE
        SET value = EXCLUDED.value, updated_at = NOW();
      `, [key, JSON.stringify(value)]);
      return true;
    } catch (err) {
      console.error(`⚠️ [PostgreSQL] Failed to set setting "${key}":`, err.message);
      return false;
    }
  }
}

export const db = new Database();
