const crypto = require('node:crypto');
const { getDb } = require('./db');
const { AppError } = require('./errors');

function hashToken(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function resolveSession(ctx) {
  const authHeader = ctx.headers.authorization || '';
  if (authHeader.startsWith('Bearer agt_')) {
    const rawToken = authHeader.slice(7).trim();
    const tokenHash = hashToken(rawToken);
    const db = getDb();
    const row = db.prepare(`
      SELECT t.id as token_id, t.expires_at as token_expires, t.revoked_at as token_revoked,
             p.*, a.name as agent_name, a.status as app_status,
             u.full_name as user_name, u.email as user_email
      FROM agent_token t
      JOIN agent_profile p ON p.id = t.agent_profile_id
      JOIN agent_app a ON a.id = p.agent_app_id
      JOIN app_user u ON u.id = p.user_id
      WHERE t.token_hash = ?
    `).get(tokenHash);

    if (!row) {
      throw new AppError(401, 'INVALID_AGENT_TOKEN', 'Agent token is invalid');
    }
    const now = new Date().toISOString();
    if (row.token_revoked || row.revoked_at || row.app_status === 'stopped' || row.expires_at <= now || row.token_expires <= now) {
      throw new AppError(401, 'PROFILE_INACTIVE', 'Agent profile or token is inactive or expired');
    }
    return {
      type: 'agent',
      userId: row.user_id,
      userName: row.user_name,
      organizationId: row.organization_id,
      roles: ['ai_agent'],
      agentProfileId: row.id,
      agentName: row.agent_name,
      scopes: JSON.parse(row.scopes),
      categoryIds: JSON.parse(row.category_ids),
      perOrderPaise: row.per_order_paise,
      monthlyPaise: row.monthly_paise
    };
  }

  let sessionToken = ctx.cookies.ss_session;
  if (!sessionToken && authHeader.startsWith('Bearer ses_')) {
    sessionToken = authHeader.slice(7).trim();
  }
  if (!sessionToken) return null;

  const db = getDb();
  const tokenHash = hashToken(sessionToken);
  const now = new Date().toISOString();
  const row = db.prepare(`
    SELECT s.id as session_id, s.expires_at, s.revoked_at,
           u.id as user_id, u.organization_id, u.email, u.full_name, u.roles, u.spend_limit_paise, u.status as user_status,
           o.name as org_name
    FROM user_session s
    JOIN app_user u ON u.id = s.user_id
    JOIN organization o ON o.id = s.organization_id
    WHERE s.token_hash = ?
  `).get(tokenHash);

  if (!row || row.revoked_at || row.expires_at <= now || row.user_status !== 'active') {
    return null;
  }

  return {
    type: 'human',
    sessionId: row.session_id,
    userId: row.user_id,
    userName: row.full_name,
    email: row.email,
    organizationId: row.organization_id,
    orgName: row.org_name,
    roles: JSON.parse(row.roles),
    spendLimitPaise: row.spend_limit_paise,
    expiresAt: row.expires_at
  };
}

function requireAuth(ctx) {
  const actor = resolveSession(ctx);
  if (!actor) {
    throw new AppError(401, 'UNAUTHORIZED', 'Sign in required or session expired');
  }
  return actor;
}

function requireHuman(ctx, allowedRoles = []) {
  const actor = resolveSession(ctx);
  if (!actor) {
    throw new AppError(401, 'UNAUTHORIZED', 'Sign in required or session expired');
  }
  if (actor.type === 'agent') {
    throw new AppError(403, 'HUMAN_REQUIRED', 'Human session required for this action');
  }
  if (allowedRoles.length > 0) {
    const ok = actor.roles.some((r) => allowedRoles.includes(r));
    if (!ok) {
      throw new AppError(403, 'FORBIDDEN', 'Your role does not allow this action');
    }
  }
  return actor;
}

function checkIdempotency(organizationId, key, rawBody) {
  if (!key) return null;
  const db = getDb();
  const reqHash = crypto.createHash('sha256').update(rawBody || '').digest('hex');
  const existing = db.prepare(`
    SELECT request_hash, status_code, response_json, created_at
    FROM idempotency_key
    WHERE organization_id = ? AND key = ?
  `).get(organizationId, key);

  if (!existing) return { reqHash, hit: false };
  if (existing.request_hash !== reqHash) {
    throw new AppError(422, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key reused with different request body');
  }
  return {
    reqHash,
    hit: true,
    status: existing.status_code,
    body: JSON.parse(existing.response_json)
  };
}

function saveIdempotency(organizationId, key, reqHash, statusCode, body) {
  if (!key) return;
  const db = getDb();
  db.prepare(`
    INSERT OR IGNORE INTO idempotency_key (organization_id, key, request_hash, status_code, response_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(organizationId, key, reqHash, statusCode, JSON.stringify(body), new Date().toISOString());
}

module.exports = {
  hashToken,
  resolveSession,
  requireAuth,
  requireHuman,
  checkIdempotency,
  saveIdempotency
};
