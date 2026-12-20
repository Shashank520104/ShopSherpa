const crypto = require('node:crypto');
const { getDb } = require('./db');

const SENSITIVE_KEYS = new Set(['password', 'password_hash', 'token', 'token_hash', 'bank_token', 'upi_pin', 'card_number']);

function maskSensitive(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(maskSensitive);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) {
      out[k] = '***';
    } else if (v && typeof v === 'object') {
      out[k] = maskSensitive(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function recordAudit({ organizationId, actorId, action, objectType, objectId, before = null, after = null, requestId = 'req_sys' }) {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO audit_event (id, organization_id, occurred_at, actor_id, action, object_type, object_id, before_json, after_json, request_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    organizationId,
    now,
    actorId || 'system',
    action,
    objectType,
    objectId,
    before ? JSON.stringify(maskSensitive(before)) : null,
    after ? JSON.stringify(maskSensitive(after)) : null,
    requestId
  );
  return id;
}

module.exports = { recordAudit, maskSensitive };
