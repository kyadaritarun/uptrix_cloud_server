// Minimal, dependency-free authentication: scrypt password hashes + HS256 signed tokens.
import crypto from 'crypto';
import { config } from './config.js';

const b64u = (input) => Buffer.from(input).toString('base64url');
const fromB64u = (s) => Buffer.from(s, 'base64url');

// ---------- Password hashing ----------
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const N = 16384, r = 8, p = 1;
  const hash = crypto.scryptSync(password, salt, 64, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, N, r, p, saltB64, hashB64] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const expected = Buffer.from(hashB64, 'base64');
    const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, {
      N: +N, r: +r, p: +p
    });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// ---------- Tokens (HS256 JWT) ----------
let jwtSecret = config.auth.jwtSecret;
if (!jwtSecret || jwtSecret.length < 32) {
  if (config.isProduction) {
    console.error('FATAL: JWT_SECRET must be set (32+ characters) when NODE_ENV=production.');
    console.error('Generate one with:  npm run generate-secret');
    process.exit(1);
  }
  jwtSecret = crypto.randomBytes(48).toString('hex');
  console.warn('WARN: JWT_SECRET not set (or too short) - using a random one. Logins will reset on every restart.');
}

export function signToken(payload, ttlSeconds = config.auth.sessionHours * 3600) {
  const header = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64u(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds }));
  const sig = crypto.createHmac('sha256', jwtSecret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token) {
  try {
    const [header, body, sig] = String(token || '').split('.');
    if (!header || !body || !sig) return null;
    if (JSON.parse(fromB64u(header).toString()).alg !== 'HS256') return null;
    const expected = crypto.createHmac('sha256', jwtSecret).update(`${header}.${body}`).digest();
    const given = fromB64u(sig);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
    const payload = JSON.parse(fromB64u(body).toString());
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// ---------- Admin credentials ----------
const DUMMY_HASH = hashPassword('dummy-password-for-timing');

export function authConfigured() {
  return Boolean(config.auth.passwordHash || config.auth.password);
}

export function checkCredentials(username, password) {
  const userOk = typeof username === 'string' &&
    username.length === config.auth.username.length &&
    crypto.timingSafeEqual(Buffer.from(username), Buffer.from(config.auth.username));

  let passOk;
  if (config.auth.passwordHash) {
    // always run scrypt so response time does not reveal whether the username exists
    passOk = verifyPassword(String(password ?? ''), userOk ? config.auth.passwordHash : DUMMY_HASH);
  } else {
    const a = crypto.createHash('sha256').update(String(password ?? '')).digest();
    const b = crypto.createHash('sha256').update(config.auth.password).digest();
    passOk = crypto.timingSafeEqual(a, b);
  }
  return userOk && passOk;
}

// ---------- Brute-force protection (per IP, in memory) ----------
const attempts = new Map(); // ip -> { count, first }
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 8;

export function loginBlocked(ip) {
  const a = attempts.get(ip);
  if (!a) return 0;
  if (Date.now() - a.first > WINDOW_MS) { attempts.delete(ip); return 0; }
  return a.count >= MAX_FAILS ? Math.ceil((WINDOW_MS - (Date.now() - a.first)) / 1000) : 0;
}
export function recordLoginFailure(ip) {
  const a = attempts.get(ip);
  if (!a || Date.now() - a.first > WINDOW_MS) attempts.set(ip, { count: 1, first: Date.now() });
  else a.count += 1;
}
export function clearLoginFailures(ip) { attempts.delete(ip); }

// ---------- Express middleware ----------
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') 
    ? header.slice(7) 
    : (req.query?.token || '');
  const payload = verifyToken(token);
  if (!payload) return res.status(401).json({ success: false, error: 'Authentication required', message: 'Authentication required' });
  req.user = payload;
  next();
}
