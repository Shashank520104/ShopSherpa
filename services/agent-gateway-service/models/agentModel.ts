import crypto from 'node:crypto';
import { getDb, withTransaction } from '../../../shared/db.ts';
import { AppError } from '../../../shared/errors.ts';
import { hashToken } from '../../../shared/authMiddleware.ts';
import { toPaise } from '../../../shared/money.ts';
import type { HumanActor } from '../../../shared/types.ts';

export const TOOL_SCOPES: Record<string, string> = {
  search_offers: 'catalogue.read',
  get_offer: 'catalogue.read',
  create_quote: 'quote.create',
  request_approval: 'order.request',
  get_order_status: 'order.read_own',
  create_rfq_draft: 'rfq.draft'
};

export const TOOL_SCHEMAS: Record<string, string[]> = {
  search_offers: ['filters', 'deliver_to'],
  get_offer: ['offer_id'],
  create_quote: ['offer_id', 'quantity', 'deliver_to'],
  request_approval: ['quote_id'],
  get_order_status: ['order_no'],
  create_rfq_draft: ['title', 'quantity', 'unit']
};

export function stripPersonalData<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(stripPersonalData) as unknown as T;
  if (typeof obj !== 'object') return obj;
  const blocked = new Set(['address', 'address_snapshot', 'line1', 'phone', 'support_phone', 'email', 'support_email', 'buyer_email', 'user_email']);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (blocked.has(k)) continue;
    out[k] = stripPersonalData(v);
  }
  return out as T;
}

export function listProfilesForUser(userId: string, organizationId: string) {
  const db = getDb();
  const profiles = db.prepare(`
    SELECT p.*, a.name as app_name, a.developer_name, a.status as app_status
    FROM agent_profile p
    JOIN agent_app a ON a.id = p.agent_app_id
    WHERE p.user_id = ? AND p.organization_id = ?
    ORDER BY p.created_at DESC
  `).all(userId, organizationId) as Record<string, any>[];

  const monthKey = new Date().toISOString().slice(0, 7);
  return profiles.map((p) => {
    const spent = (db.prepare(`
      SELECT COALESCE(SUM(amount_paise), 0) as total
      FROM agent_spend
      WHERE agent_profile_id = ? AND spend_month = ? AND state IN ('open', 'spent')
    `).get(p.id, monthKey) as { total: number }).total;
    const activity = db.prepare(`
      SELECT * FROM agent_call WHERE agent_profile_id = ? ORDER BY created_at DESC LIMIT 10
    `).all(p.id) as Record<string, any>[];
    return { ...p, used_and_open_paise: spent, activity };
  });
}

export function listApps() {
  return getDb().prepare(`SELECT * FROM agent_app ORDER BY name ASC`).all();
}

export function connectAgentProfile(userId: string, organizationId: string, payload: Record<string, any>) {
  const db = getDb();
  const user = db.prepare(`SELECT * FROM app_user WHERE id = ?`).get(userId) as Record<string, any> | undefined;
  if (user && user.is_minor) {
    throw new AppError(403, 'MINOR_ACCOUNT', 'Children accounts cannot connect AI agents');
  }
  const app = db.prepare(`SELECT * FROM agent_app WHERE id = ? AND status IN ('active', 'test')`).get(payload.agent_app_id) as Record<string, any> | undefined;
  if (!app) throw new AppError(404, 'AGENT_APP_NOT_FOUND', 'Approved agent app not found');

  const perOrderPaise = toPaise(payload.per_order_limit || 4000);
  const monthlyPaise = toPaise(payload.monthly_limit || 10000);
  if (perOrderPaise < 100 || perOrderPaise > 20000000 || monthlyPaise < perOrderPaise) {
    throw new AppError(422, 'INVALID_LIMITS', 'Monthly limit must be at least per-order limit');
  }

  const now = new Date();
  const maxExp = new Date(now.getTime() + 365 * 86400000);
  const expDate = payload.expires_at ? new Date(payload.expires_at) : new Date(now.getTime() + 90 * 86400000);
  if (expDate > maxExp) {
    throw new AppError(422, 'INVALID_EXPIRY', 'Expiry cannot exceed 12 months');
  }

  const scopes = Array.isArray(payload.scopes) && payload.scopes.length > 0
    ? payload.scopes
    : ['catalogue.read', 'quote.create', 'order.request', 'order.read_own'];

  const categoryIds = Array.isArray(payload.category_ids) && payload.category_ids.length > 0
    ? payload.category_ids
    : (db.prepare(`SELECT id FROM category`).all() as Array<{ id: string }>).map((c) => c.id);

  const profileId = crypto.randomUUID();
  const nowStr = now.toISOString();

  db.prepare(`
    INSERT INTO agent_profile (id, organization_id, user_id, agent_app_id, scopes, category_ids, per_order_paise, monthly_paise, approval_mode, expires_at, version, created_at, updated_at, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `).run(
    profileId, organizationId, userId, app.id, JSON.stringify(scopes), JSON.stringify(categoryIds),
    perOrderPaise, monthlyPaise, payload.approval_mode || 'every', expDate.toISOString(), nowStr, nowStr, userId, userId
  );

  const rawToken = 'agt_' + crypto.randomBytes(24).toString('hex');
  const tokenExpires = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO agent_token (id, agent_profile_id, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), profileId, hashToken(rawToken), tokenExpires, nowStr);

  return {
    profile: db.prepare(`SELECT * FROM agent_profile WHERE id = ?`).get(profileId) as Record<string, any>,
    token: rawToken,
    token_expires_at: tokenExpires
  };
}

export function issueTokenForProfile(profileId: string, userId: string) {
  const db = getDb();
  const p = db.prepare(`SELECT * FROM agent_profile WHERE id = ? AND user_id = ?`).get(profileId, userId) as Record<string, any> | undefined;
  if (!p || p.revoked_at) throw new AppError(404, 'PROFILE_NOT_FOUND', 'Active profile not found');
  const rawToken = 'agt_' + crypto.randomBytes(24).toString('hex');
  const nowStr = new Date().toISOString();
  const tokenExpires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO agent_token (id, agent_profile_id, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), profileId, hashToken(rawToken), tokenExpires, nowStr);
  return { token: rawToken, expires_at: tokenExpires };
}

export function updateProfileLimits(profileId: string, userId: string, payload: Record<string, any>) {
  const db = getDb();
  const p = db.prepare(`SELECT * FROM agent_profile WHERE id = ? AND user_id = ?`).get(profileId, userId) as Record<string, any> | undefined;
  if (!p) throw new AppError(404, 'PROFILE_NOT_FOUND', 'Agent profile not found');

  const newOrderPaise = payload.per_order_limit !== undefined ? toPaise(payload.per_order_limit) : Number(p.per_order_paise);
  const newMonthlyPaise = payload.monthly_limit !== undefined ? toPaise(payload.monthly_limit) : Number(p.monthly_paise);
  const raising = newOrderPaise > p.per_order_paise || newMonthlyPaise > p.monthly_paise;

  if (raising && !payload.otp_code) {
    throw new AppError(422, 'OTP_REQUIRED', 'Raising a limit requires a one-time confirmation code');
  }
  if (newMonthlyPaise < newOrderPaise) {
    throw new AppError(422, 'INVALID_LIMITS', 'Monthly limit must be at least per-order limit');
  }

  const nowStr = new Date().toISOString();
  db.prepare(`
    UPDATE agent_profile SET per_order_paise = ?, monthly_paise = ?, version = version + 1, updated_at = ?, updated_by = ?
    WHERE id = ?
  `).run(newOrderPaise, newMonthlyPaise, nowStr, userId, profileId);

  return db.prepare(`SELECT * FROM agent_profile WHERE id = ?`).get(profileId) as Record<string, any>;
}

export function revokeProfile(profileId: string, actor: HumanActor, reason?: string) {
  return withTransaction((db) => {
    const p = db.prepare(`SELECT * FROM agent_profile WHERE id = ?`).get(profileId) as Record<string, any> | undefined;
    if (!p) throw new AppError(404, 'PROFILE_NOT_FOUND', 'Agent profile not found');
    const isOp = actor.roles.includes('platform_operator');
    if (!isOp && p.user_id !== actor.userId) {
      throw new AppError(404, 'PROFILE_NOT_FOUND', 'Agent profile not found');
    }
    if (isOp && !reason) {
      throw new AppError(422, 'NOTE_REQUIRED', 'A note is needed for every operator stop');
    }
    const nowStr = new Date().toISOString();
    if (p.revoked_at) {
      return { status: 'revoked', revoked_at: p.revoked_at, cancelled_requests: 0, released_reservations: 0 };
    }
    db.prepare(`UPDATE agent_profile SET revoked_at = ?, revoke_reason = ?, updated_at = ?, updated_by = ? WHERE id = ?`)
      .run(nowStr, reason || 'Stopped by buyer', nowStr, actor.userId, profileId);
    db.prepare(`UPDATE agent_token SET revoked_at = ? WHERE agent_profile_id = ? AND revoked_at IS NULL`)
      .run(nowStr, profileId);

    const openSpends = db.prepare(`SELECT quote_id FROM agent_spend WHERE agent_profile_id = ? AND state = 'open'`).all(profileId) as Array<{ quote_id: string }>;
    db.prepare(`UPDATE agent_spend SET state = 'released', updated_at = ? WHERE agent_profile_id = ? AND state = 'open'`)
      .run(nowStr, profileId);

    let releasedRes = 0;
    for (const s of openSpends) {
      const r = db.prepare(`UPDATE stock_reservation SET released_at = ? WHERE quote_id = ? AND released_at IS NULL`).run(nowStr, s.quote_id);
      releasedRes += Number(r.changes);
      db.prepare(`UPDATE quote SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'quoted'`).run(nowStr, s.quote_id);
    }

    return {
      status: 'revoked',
      revoked_at: nowStr,
      cancelled_requests: openSpends.length,
      released_reservations: releasedRes
    };
  });
}

export function logAgentCall(params: {
  organizationId: string;
  agentProfileId: string;
  tool: string;
  requestId?: string;
  purpose?: string;
  args: unknown;
  decision: 'allowed' | 'refused';
  reason: string;
  durationMs: number;
}) {
  const db = getDb();
  db.prepare(`
    INSERT INTO agent_call (id, organization_id, agent_profile_id, tool, request_id, purpose, arguments_json, decision, reason, duration_ms, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    params.organizationId,
    params.agentProfileId,
    params.tool,
    params.requestId || null,
    params.purpose ? String(params.purpose).slice(0, 200) : null,
    JSON.stringify(stripPersonalData(params.args || {})).slice(0, 4096),
    params.decision,
    params.reason || null,
    params.durationMs,
    new Date().toISOString()
  );
}

export function checkRateAndLimits(agentProfileId: string, toolName: string): void {
  const db = getDb();
  const minAgo = new Date(Date.now() - 60000).toISOString();
  const callsLastMin = (db.prepare(`
    SELECT COUNT(*) as c FROM agent_call WHERE agent_profile_id = ? AND created_at >= ?
  `).get(agentProfileId, minAgo) as { c: number }).c;
  if (callsLastMin >= 60) {
    throw new AppError(429, 'RATE_LIMITED', 'Maximum 60 calls per minute exceeded', [], { retry_after: 60 });
  }

  if (toolName === 'create_quote') {
    const nowStr = new Date().toISOString();
    const openQuotes = (db.prepare(`
      SELECT COUNT(*) as c FROM quote WHERE agent_profile_id = ? AND status = 'quoted' AND expires_at > ?
    `).get(agentProfileId, nowStr) as { c: number }).c;
    if (openQuotes >= 5) {
      throw new AppError(429, 'TOO_MANY_OPEN_QUOTES', 'Maximum 5 open quotes allowed per agent profile');
    }
  }

  if (toolName === 'request_approval') {
    const hourAgo = new Date(Date.now() - 3600000).toISOString();
    const approvalsLastHour = (db.prepare(`
      SELECT COUNT(*) as c FROM agent_call
      WHERE agent_profile_id = ? AND tool = 'request_approval' AND decision = 'allowed' AND created_at >= ?
    `).get(agentProfileId, hourAgo) as { c: number }).c;
    if (approvalsLastHour >= 3) {
      throw new AppError(429, 'TOO_MANY_APPROVAL_REQUESTS', 'Maximum 3 approval requests per hour exceeded');
    }
  }
}

export function opsListAgents() {
  const db = getDb();
  const apps = db.prepare(`SELECT * FROM agent_app ORDER BY name ASC`).all() as Record<string, any>[];
  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  return apps.map((a) => {
    const buyers = (db.prepare(`SELECT COUNT(DISTINCT user_id) as c FROM agent_profile WHERE agent_app_id = ? AND revoked_at IS NULL`).get(a.id) as { c: number }).c;
    const stats = db.prepare(`
      SELECT COUNT(*) as total,
             SUM(CASE WHEN ac.decision = 'refused' THEN 1 ELSE 0 END) as refused
      FROM agent_call ac
      JOIN agent_profile ap ON ap.id = ac.agent_profile_id
      WHERE ap.agent_app_id = ? AND ac.created_at >= ?
    `).get(a.id, dayAgo) as { total: number; refused: number };
    const total = stats.total || 0;
    const refused = stats.refused || 0;
    return {
      ...a,
      buyers,
      calls_24h: total,
      refused_pct: total > 0 ? Math.round((refused / total) * 1000) / 10 : 0
    };
  });
}

export function stopAgentApp(appId: string, note: string | undefined, operatorId: string) {
  if (!note || !note.trim()) {
    throw new AppError(422, 'NOTE_REQUIRED', 'A note is needed for every stop');
  }
  return withTransaction((db) => {
    const app = db.prepare(`SELECT * FROM agent_app WHERE id = ?`).get(appId);
    if (!app) throw new AppError(404, 'AGENT_APP_NOT_FOUND', 'Agent app not found');
    const nowStr = new Date().toISOString();
    db.prepare(`UPDATE agent_app SET status = 'stopped', stop_note = ? WHERE id = ?`).run(note, appId);
    const profiles = db.prepare(`SELECT id FROM agent_profile WHERE agent_app_id = ? AND revoked_at IS NULL`).all(appId) as Array<{ id: string }>;
    for (const p of profiles) {
      db.prepare(`UPDATE agent_profile SET revoked_at = ?, revoke_reason = ?, updated_at = ?, updated_by = ? WHERE id = ?`)
        .run(nowStr, note, nowStr, operatorId, p.id);
      db.prepare(`UPDATE agent_token SET revoked_at = ? WHERE agent_profile_id = ? AND revoked_at IS NULL`).run(nowStr, p.id);
      db.prepare(`UPDATE agent_spend SET state = 'released', updated_at = ? WHERE agent_profile_id = ? AND state = 'open'`).run(nowStr, p.id);
    }
    return { app_id: appId, status: 'stopped', note, profiles_revoked: profiles.length };
  });
}
