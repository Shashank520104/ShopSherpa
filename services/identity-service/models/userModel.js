const crypto = require('node:crypto');
const { getDb } = require('../../../shared/db');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const parts = stored.split('$');
  if (parts.length !== 3) return false;
  const salt = parts[1];
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function findUserByEmail(email) {
  const db = getDb();
  return db.prepare(`
    SELECT u.*, o.name as org_name
    FROM app_user u
    JOIN organization o ON o.id = u.organization_id
    WHERE lower(u.email) = lower(?)
  `).get(email);
}

function recordFailedLogin(user) {
  const db = getDb();
  const nextAttempts = (user.failed_attempts || 0) + 1;
  const lockedUntil = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
  db.prepare(`
    UPDATE app_user SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?
  `).run(nextAttempts, lockedUntil, new Date().toISOString(), user.id);
}

function resetFailedLogin(userId) {
  const db = getDb();
  db.prepare(`
    UPDATE app_user SET failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?
  `).run(new Date().toISOString(), userId);
}

function createSession(userId, organizationId) {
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

function revokeSession(sessionId) {
  const db = getDb();
  db.prepare(`UPDATE user_session SET revoked_at = ? WHERE id = ?`).run(new Date().toISOString(), sessionId);
}

function getAddressesForUser(userId, organizationId) {
  const db = getDb();
  return db.prepare(`
    SELECT id, label, line1, city, pin_code, version
    FROM user_address
    WHERE user_id = ? AND organization_id = ?
    ORDER BY created_at DESC
  `).all(userId, organizationId);
}

function createAddress(userId, organizationId, { label, line1, city, pin_code }) {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO user_address (id, organization_id, user_id, label, line1, city, pin_code, version, created_at, updated_at, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `).run(id, organizationId, userId, label, line1, city, pin_code, now, now, userId, userId);
  return { id, label, line1, city, pin_code, version: 1 };
}

function listDemoAccounts() {
  const db = getDb();
  return db.prepare(`
    SELECT u.email, u.full_name, u.roles, o.name as organization
    FROM app_user u
    JOIN organization o ON o.id = u.organization_id
    WHERE u.status = 'active'
    ORDER BY u.created_at ASC
  `).all();
}

module.exports = {
  hashPassword,
  verifyPassword,
  findUserByEmail,
  recordFailedLogin,
  resetFailedLogin,
  createSession,
  revokeSession,
  getAddressesForUser,
  createAddress,
  listDemoAccounts
};
