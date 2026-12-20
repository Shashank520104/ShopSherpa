import crypto from 'node:crypto';
import { getDb } from './db.ts';

const SENSITIVE_KEYS = new Set(['password', 'password_hash', 'token', 'token_hash', 'bank_token', 'upi_pin', 'card_number']);

export function maskSensitive(obj: unknown): unknown {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(maskSensitive);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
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

export interface AuditInput {
  organizationId: string;
  actorId: string;
  action: string;
  objectType: string;
  objectId: string;
  before?: unknown;
  after?: unknown;
  requestId?: string;
}

export function recordAudit(input: AuditInput): string {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO audit_event (id, organization_id, occurred_at, actor_id, action, object_type, object_id, before_json, after_json, request_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.organizationId,
    now,
    input.actorId || 'system',
    input.action,
    input.objectType,
    input.objectId,
    input.before ? JSON.stringify(maskSensitive(input.before)) : null,
    input.after ? JSON.stringify(maskSensitive(input.after)) : null,
    input.requestId || 'req_sys'
  );
  return id;
}
