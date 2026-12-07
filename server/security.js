import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

export class HttpError extends Error {
  constructor(status, message, code = 'ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function nowIso() {
  return new Date().toISOString();
}

export function addDays(iso, days) {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

export function addMonths(iso, months) {
  const date = new Date(iso);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString();
}

export function str(value, max = 200) {
  return String(value ?? '').trim().slice(0, max);
}

export function normalizeEmail(value) {
  const email = str(value, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function passwordError(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters.';
  }
  if (password.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include a letter and a number.';
  }
  return null;
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${Buffer.from(derived).toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const [algo, salt, hex] = String(stored || '').split('$');
  if (algo !== 'scrypt' || !salt || !hex) return false;
  const derived = Buffer.from(await scrypt(password, salt, 64));
  const actual = Buffer.from(hex, 'hex');
  if (actual.length !== derived.length) return false;
  return timingSafeEqual(actual, derived);
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function secretHash(value) {
  if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
    throw new HttpError(500, 'SESSION_SECRET is not configured.', 'SERVER_MISCONFIGURED');
  }
  return sha256(`${process.env.SESSION_SECRET || 'development-only'}:${value}`);
}

export function newToken() {
  return randomBytes(32).toString('base64url');
}

export function initials(name) {
  const parts = str(name, 80).split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('') || 'U';
}

export function paymentsMode() {
  if (process.env.PAYMENTS_MODE === 'live') return 'live';
  if (process.env.PAYMENTS_MODE === 'test') return 'test';
  return process.env.NODE_ENV === 'production' ? 'live' : 'test';
}

export function appOrigin() {
  return (process.env.APP_ORIGIN || 'http://localhost:5173').replace(/\/$/, '');
}

export function adminEmails() {
  return (process.env.PLATFORM_ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function hmacHex(secret, payload) {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function safeEqualHex(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export function assertNoCardData(fields) {
  const sensitive = fields.filter((value) => value != null).map((value) => String(value));
  for (const value of sensitive) {
    if (/\b(?:cvv|cvc|card\s*pin|one[-\s]?time\s*password)\b/i.test(value)) {
      throw new HttpError(400, 'Do not enter card security codes, PINs, or one-time passwords.', 'SENSITIVE_PAYMENT_DATA');
    }
    const groups = value.match(/\d[\d\s-]{11,22}\d/g) || [];
    for (const group of groups) {
      const digits = group.replace(/\D/g, '');
      if (digits.length >= 13 && digits.length <= 19) {
        throw new HttpError(400, 'Do not enter card numbers. Store a payment reference only.', 'SENSITIVE_PAYMENT_DATA');
      }
    }
  }
}

export function parseJson(value, fallback) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}
