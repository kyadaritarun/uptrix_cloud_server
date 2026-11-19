import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import QRCode from 'qrcode';
import { checkCredentials } from './auth.js';
import { config } from './config.js';
import { db } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TWO_FA_FILE = path.join(__dirname, '../data/2fa.json');

const B32_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;

    while (bits >= 5) {
      output += B32_CHARS[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += B32_CHARS[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(input) {
  const clean = String(input || '').toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];

  for (let i = 0; i < clean.length; i++) {
    const val = B32_CHARS.indexOf(clean[i]);
    if (val === -1) continue;

    value = (value << 5) | val;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

export function generateSecret(byteLength = 20) {
  const buf = crypto.randomBytes(byteLength);
  return base32Encode(buf);
}

export function generateTOTP(secret, timestamp = Date.now(), step = 30) {
  const counter = Math.floor(timestamp / 1000 / step);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigInt64BE(BigInt(counter), 0);

  const key = base32Decode(secret);
  const hmac = crypto.createHmac('sha1', key).update(counterBuffer).digest();

  const offset = hmac[hmac.length - 1] & 0x0f;
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const code = (codeInt % 1000000).toString().padStart(6, '0');
  return code;
}

export function verifyTOTP(token, secret, tolerance = 1) {
  if (!token || !secret) return false;
  const cleanToken = String(token).replace(/\s+/g, '');
  if (cleanToken.length !== 6) return false;

  const now = Date.now();
  for (let i = -tolerance; i <= tolerance; i++) {
    const generated = generateTOTP(secret, now + i * 30 * 1000);
    if (crypto.timingSafeEqual(Buffer.from(cleanToken), Buffer.from(generated))) {
      return true;
    }
  }
  return false;
}

function hashCode(code) {
  return crypto.createHash('sha256').update(String(code).toUpperCase().trim()).digest('hex');
}

export function generateRecoveryCodes(count = 8) {
  const plain = [];
  const hashed = [];

  for (let i = 0; i < count; i++) {
    const part1 = crypto.randomBytes(2).toString('hex').toUpperCase();
    const part2 = crypto.randomBytes(2).toString('hex').toUpperCase();
    const formatted = `${part1}-${part2}`;
    plain.push(formatted);
    hashed.push(hashCode(formatted));
  }

  return { plain, hashed };
}

class TwoFactorManager {
  constructor() {
    this.data = null;
    this.pendingSecret = null;
    this._load();
    this._initDb();
  }

  async _initDb() {
    if (!db.isConfigured()) return;
    try {
      const fromDb = await db.getSetting('2fa');
      if (fromDb && typeof fromDb === 'object') {
        this.data = fromDb;
      }
    } catch (e) {
      console.warn('[PostgreSQL] Could not load 2fa:', e.message);
    }
  }

  _load() {
    try {
      if (fs.existsSync(TWO_FA_FILE)) {
        const raw = fs.readFileSync(TWO_FA_FILE, 'utf8');
        this.data = JSON.parse(raw);
      } else {
        this.data = null;
      }
    } catch (err) {
      console.warn('Could not read 2fa.json:', err.message);
      this.data = null;
    }
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(TWO_FA_FILE), { recursive: true });
      fs.writeFileSync(TWO_FA_FILE, JSON.stringify(this.data, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch (err) {
      console.error('Could not save 2fa.json:', err.message);
    }
    if (db.isConfigured()) {
      db.setSetting('2fa', this.data).catch((e) => {
        console.warn('[PostgreSQL] Could not save 2fa:', e.message);
      });
    }
  }

  is2FAEnabled() {
    return Boolean(this.data && this.data.enabled && this.data.secret);
  }

  getStatus() {
    return {
      enabled: this.is2FAEnabled(),
      enabledAt: this.data ? this.data.enabledAt : null
    };
  }

  async setup(username = config.auth.username || 'admin') {
    const secret = generateSecret();
    this.pendingSecret = secret;

    const issuer = 'Uptrix Control Plane';
    const otpauthUrl = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(username)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

    const qrCode = await QRCode.toDataURL(otpauthUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      scale: 6,
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      }
    });

    return {
      secret,
      qrCode,
      otpauthUrl
    };
  }

  confirm(code, secretProvided = null) {
    const secretToUse = secretProvided || this.pendingSecret;
    if (!secretToUse) {
      throw new Error('No pending 2FA setup found. Please generate a setup QR code first.');
    }

    const valid = verifyTOTP(code, secretToUse);
    if (!valid) {
      throw new Error('Invalid 6-digit code. Check the time on your phone and try again.');
    }

    const { plain, hashed } = generateRecoveryCodes(8);

    this.data = {
      enabled: true,
      secret: secretToUse,
      recoveryCodes: hashed,
      enabledAt: new Date().toISOString()
    };
    this.pendingSecret = null;
    this._save();

    return {
      success: true,
      recoveryCodes: plain
    };
  }

  verifyLogin(code) {
    if (!this.is2FAEnabled()) return true;
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return false;

    // 1. Try 6-digit TOTP code
    if (/^\d{6}$/.test(clean)) {
      if (verifyTOTP(clean, this.data.secret)) {
        return true;
      }
    }

    // 2. Try single-use recovery code (format: XXXX-XXXX or XXXXXXXX)
    const normalized = clean.includes('-') ? clean : (clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean);
    const hash = hashCode(normalized);
    const codeIndex = (this.data.recoveryCodes || []).indexOf(hash);

    if (codeIndex !== -1) {
      // Burn the single-use recovery code
      this.data.recoveryCodes.splice(codeIndex, 1);
      this._save();
      console.log(`[2FA] Single-use backup recovery code was used. Remaining codes: ${this.data.recoveryCodes.length}`);
      return true;
    }

    return false;
  }

  disable(password) {
    if (!checkCredentials(config.auth.username, password)) {
      throw new Error('Incorrect master password.');
    }

    this.data = null;
    this.pendingSecret = null;
    try {
      if (fs.existsSync(TWO_FA_FILE)) {
        fs.unlinkSync(TWO_FA_FILE);
      }
    } catch (err) {
      // ignore
    }
    if (db.isConfigured()) {
      db.setSetting('2fa', null).catch(() => {});
    }

    return {
      success: true,
      message: 'Two-factor authentication has been disabled.'
    };
  }
}

export const totpManager = new TwoFactorManager();
