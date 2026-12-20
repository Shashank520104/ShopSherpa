import crypto from 'node:crypto';
import { getDb } from '../../../shared/db.ts';

export interface UserRow {
  id: string;
  organization_id: string;
  org_name: string;
  email: string;
  full_name: string;
  password_hash: string;
  roles: string;
  spend_limit_paise: number;
  status: string;
  failed_attempts: number;
  locked_until: string | null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const parts = stored.split('$');
  if (parts.length !== 3) return false;
  const salt = parts[1];
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function findUserByEmail(email: string): UserRow | undefined {
  const db = getDb();
  return db.prepare(`
    SELECT u.*, o.name as org_name
    FROM app_user u
    JOIN organization o ON o.id = u.organization_id
    WHERE lower(u.email) = lower(?)
  `).get(email) as UserRow | undefined;
}

export function recordFailedLogin(user: UserRow): void {
  const db = getDb();
  const nextAttempts = (user.failed_attempts || 0) + 1;
  const lockedUntil = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
  db.prepare(`
    UPDATE app_user SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?
  `).run(nextAttempts, lockedUntil, new Date().toISOString(), user.id);
}

export function resetFailedLogin(userId: string): void {
  const db = getDb();
  db.prepare(`
    UPDATE app_user SET failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?
  `).run(new Date().toISOString(), userId);
}

export function createSession(userId: string, organizationId: string) {
  const db = getDb();
  const rawToken = 'ses_' + crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO user_session (id, user_id, organization_id, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, userId, organizationId, tokenHash, expiresAt, now.toISOString());
  return { rawToken, expiresAt, sessionId: id };
}

export function revokeSession(sessionId: string): void {
  const db = getDb();
  db.prepare(`UPDATE user_session SET revoked_at = ? WHERE id = ?`).run(new Date().toISOString(), sessionId);
}

export function getAddressesForUser(userId: string, organizationId: string) {
  const db = getDb();
  return db.prepare(`
    SELECT id, label, line1, city, pin_code, version
    FROM user_address
    WHERE user_id = ? AND organization_id = ?
    ORDER BY created_at DESC
  `).all(userId, organizationId) as Record<string, any>[];
}

export function createAddress(
  userId: string,
  organizationId: string,
  input: { label: string; line1: string; city: string; pin_code: string }
) {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO user_address (id, organization_id, user_id, label, line1, city, pin_code, version, created_at, updated_at, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `).run(id, organizationId, userId, input.label, input.line1, input.city, input.pin_code, now, now, userId, userId);
  return { id, ...input, version: 1 };
}

export function listDemoAccounts() {
  const db = getDb();
  return db.prepare(`
    SELECT u.email, u.full_name, u.roles, o.name as organization
    FROM app_user u
    JOIN organization o ON o.id = u.organization_id
    WHERE u.status = 'active'
    ORDER BY u.created_at ASC
  `).all() as Record<string, any>[];
}
