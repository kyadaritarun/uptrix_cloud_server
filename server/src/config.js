import 'dotenv/config';
import fs from 'fs';

const env = (key, fallback = '') => {
  const v = process.env[key];
  return v === undefined || v === '' ? fallback : v;
};

export const config = {
  port: parseInt(env('PORT', '5000'), 10),
  isProduction: env('NODE_ENV') === 'production',

  // Where the browser UI is served from when it is NOT the same origin as this API
  // (e.g. a separate static host). Leave empty when the server serves client/dist itself.
  corsOrigins: env('CORS_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean),

  // Folder on the VPS that holds deployed apps.
  appsDir: env('APPS_DIR', '/opt/uptrix-apps').replace(/\/+$/, ''),
  uploadLimitMb: parseInt(env('UPLOAD_LIMIT_MB', '150'), 10),

  // --- Panel login (see README -> "Login") ---
  auth: {
    username: env('ADMIN_USERNAME', 'admin'),
    passwordHash: env('ADMIN_PASSWORD_HASH'),   // preferred: output of `npm run hash-password`
    password: env('ADMIN_PASSWORD'),            // plain text fallback (dev only)
    jwtSecret: env('JWT_SECRET'),
    sessionHours: parseInt(env('SESSION_HOURS', '12'), 10)
  },

  // --- VPS to auto-connect to on boot. NO defaults: nothing secret lives in source code. ---
  vps: {
    host: env('VPS_HOST'),
    port: parseInt(env('VPS_PORT', '22'), 10),
    username: env('VPS_USER', 'root'),
    password: env('VPS_PASSWORD'),
    privateKeyPath: env('VPS_PRIVATE_KEY_PATH'),
    privateKeyInline: env('VPS_PRIVATE_KEY')    // alternative: key contents (use \n for newlines)
  },

  // --- Database Settings (PostgreSQL) ---
  db: {
    host: env('DB_HOST'),
    port: parseInt(env('DB_PORT', '5432'), 10),
    database: env('DB_NAME'),
    user: env('DB_USER'),
    password: env('DB_PASSWORD')
  },

  // Only touch PostgreSQL's pg_hba.conf for remote access if you explicitly allow a network.
  // Example: POSTGRES_REMOTE_CIDR=203.0.113.7/32   (never use 0.0.0.0/0)
  postgresRemoteCidr: env('POSTGRES_REMOTE_CIDR')
};

export function loadVpsPrivateKey() {
  const { privateKeyPath, privateKeyInline } = config.vps;
  if (privateKeyInline) return privateKeyInline.replace(/\\n/g, '\n');
  if (privateKeyPath) return fs.readFileSync(privateKeyPath, 'utf8');
  return undefined;
}
