import crypto from 'node:crypto';
import { getDb, withTransaction } from '../../../shared/db.ts';
import { AppError } from '../../../shared/errors.ts';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export interface MerchantRow {
  id: string;
  organization_id: string;
  legal_name: string;
  trade_name: string;
  gstin: string | null;
  address: string;
  pin_code: string;
  bank_token: string | null;
  return_rule: string;
  support_phone: string;
  support_email: string;
  status: string;
  review_note: string | null;
  reliability_score: number;
  total_orders: number;
  cancelled_orders: number;
  late_orders: number;
  version: number;
}

export function computeReliability(totalOrders: number, cancelledOrders: number, lateOrders: number) {
  if (totalOrders < 20) {
    return { score: null, label: 'New seller', cancellation_pct: 0, late_pct: 0 };
  }
  const cancelPct = (cancelledOrders / totalOrders) * 100;
  const latePct = (lateOrders / totalOrders) * 100;
  const raw = 100 - 3 * cancelPct - 2 * latePct;
  const score = Math.max(0, Math.round(raw * 10) / 10);
  return {
    score,
    label: `Reliability ${score}`,
    cancellation_pct: Math.round(cancelPct * 10) / 10,
    late_pct: Math.round(latePct * 10) / 10
  };
}

export function getMerchantByOrg(organizationId: string): MerchantRow | undefined {
  return getDb().prepare(`SELECT * FROM merchant WHERE organization_id = ?`).get(organizationId) as MerchantRow | undefined;
}

export function getMerchantById(merchantId: string): MerchantRow | undefined {
  return getDb().prepare(`SELECT * FROM merchant WHERE id = ?`).get(merchantId) as MerchantRow | undefined;
}

export function listMerchantsForOps(statusFilter?: string): MerchantRow[] {
  const db = getDb();
  if (statusFilter) {
    return db.prepare(`SELECT * FROM merchant WHERE status = ? ORDER BY created_at DESC`).all(statusFilter) as unknown as MerchantRow[];
  }
  return db.prepare(`SELECT * FROM merchant ORDER BY created_at DESC`).all() as unknown as MerchantRow[];
}

export function registerMerchant(organizationId: string, userId: string, payload: Record<string, any>): MerchantRow {
  const db = getDb();
  const { legal_name, trade_name, gstin, address, pin_code, support_phone, support_email, return_rule } = payload;
  if (!legal_name || String(legal_name).length < 2 || String(legal_name).length > 150) {
    throw new AppError(422, 'INVALID_NAME', 'Legal name must be 2 to 150 characters');
  }
  if (!/^[1-9][0-9]{5}$/.test(String(pin_code || ''))) {
    throw new AppError(422, 'INVALID_PIN', 'PIN code must be 6 digits and not start with 0');
  }
  if (gstin && !GSTIN_REGEX.test(String(gstin).toUpperCase())) {
    throw new AppError(422, 'INVALID_GSTIN', 'GSTIN format is invalid');
  }
  const existingGstin = gstin
    ? db.prepare(`SELECT id FROM merchant WHERE gstin = ? AND organization_id != ?`).get(String(gstin).toUpperCase(), organizationId)
    : null;
  const status = existingGstin ? 'under_review' : 'details_complete';
  const reviewNote = existingGstin ? 'Duplicate GSTIN detected; requires operator review' : null;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO merchant (id, organization_id, legal_name, trade_name, gstin, address, pin_code, return_rule, support_phone, support_email, status, review_note, version, created_at, updated_at, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `).run(
    id, organizationId, String(legal_name), String(trade_name || legal_name),
    gstin ? String(gstin).toUpperCase() : null, String(address || ''), String(pin_code),
    String(return_rule || '7 days, unused'), String(support_phone || ''), String(support_email || ''),
    status, reviewNote, now, now, userId, userId
  );

  return getMerchantById(id)!;
}

export function getDeliveryRules(merchantId: string): Record<string, any>[] {
  return getDb().prepare(`SELECT * FROM delivery_rule WHERE merchant_id = ? ORDER BY pin_start ASC`).all(merchantId) as Record<string, any>[];
}

export function addDeliveryRule(organizationId: string, merchantId: string, userId: string, payload: Record<string, any>) {
  const db = getDb();
  const { area_name, pin_start, pin_end, packing_days, travel_days, charge_paise, free_above_paise } = payload;
  if (!/^[1-9][0-9]{5}$/.test(String(pin_start || '')) || !/^[1-9][0-9]{5}$/.test(String(pin_end || ''))) {
    throw new AppError(422, 'INVALID_PIN_RANGE', 'PIN code range must contain valid 6-digit PINs');
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO delivery_rule (id, organization_id, merchant_id, area_name, pin_start, pin_end, packing_days, travel_days, charge_paise, free_above_paise, version, created_at, updated_at, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `).run(id, organizationId, merchantId, String(area_name), String(pin_start), String(pin_end), Number(packing_days || 1), Number(travel_days || 1), Number(charge_paise || 0), Number(free_above_paise || 0), now, now, userId, userId);
  return db.prepare(`SELECT * FROM delivery_rule WHERE id = ?`).get(id);
}

export function requestBankChange(organizationId: string, merchantId: string, userId: string, newBankToken: string) {
  const db = getDb();
  const m = getMerchantById(merchantId);
  if (!m) throw new AppError(404, 'NOT_FOUND', 'Merchant not found');
  const id = crypto.randomUUID();
  const now = new Date();
  const effectiveAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO merchant_bank_change (id, organization_id, merchant_id, old_bank_token, new_bank_token, confirmed_by, effective_at, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
  `).run(id, organizationId, merchantId, m.bank_token, newBankToken, userId, effectiveAt, now.toISOString());
  return {
    id,
    effective_at: effectiveAt,
    active_bank_token: m.bank_token,
    message: 'Bank change recorded. Old verified account remains active for 24 hours.'
  };
}

export function updateMerchantStatus(merchantId: string, nextStatus: string, note: string | undefined, operatorId: string): MerchantRow {
  const allowed: Record<string, string[]> = {
    registered: ['details_complete', 'under_review', 'closed'],
    details_complete: ['under_review', 'active', 'closed'],
    under_review: ['active', 'details_complete', 'closed'],
    active: ['paused', 'closed'],
    paused: ['active', 'closed'],
    closed: []
  };
  return withTransaction((db) => {
    const m = db.prepare(`SELECT * FROM merchant WHERE id = ?`).get(merchantId) as MerchantRow | undefined;
    if (!m) throw new AppError(404, 'NOT_FOUND', 'Merchant not found');
    if (!allowed[m.status]?.includes(nextStatus)) {
      throw new AppError(409, 'INVALID_TRANSITION', `Cannot move merchant from ${m.status} to ${nextStatus}`);
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE merchant SET status = ?, review_note = ?, version = version + 1, updated_at = ?, updated_by = ?
      WHERE id = ? AND version = ?
    `).run(nextStatus, note || m.review_note, now, operatorId, merchantId, m.version);
    if (nextStatus === 'paused') {
      db.prepare(`UPDATE offer SET status = 'paused', updated_at = ? WHERE merchant_id = ? AND status = 'active'`).run(now, merchantId);
    } else if (nextStatus === 'active' && m.status === 'paused') {
      db.prepare(`UPDATE offer SET status = 'active', updated_at = ? WHERE merchant_id = ? AND status = 'paused'`).run(now, merchantId);
    }
    return db.prepare(`SELECT * FROM merchant WHERE id = ?`).get(merchantId) as unknown as MerchantRow;
  });
}

export function getMerchantTasks(merchantId: string) {
  const db = getDb();
  const ordersToPack = (db.prepare(`
    SELECT COUNT(*) as c FROM customer_order WHERE merchant_id = ? AND status IN ('ordered', 'accepted')
  `).get(merchantId) as { c: number }).c;
  const openReturns = (db.prepare(`
    SELECT COUNT(*) as c FROM return_request r
    JOIN customer_order o ON o.id = r.order_id
    WHERE o.merchant_id = ? AND r.status = 'requested'
  `).get(merchantId) as { c: number }).c;
  const cutoff72h = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
  const staleOffers = (db.prepare(`
    SELECT COUNT(*) as c FROM offer WHERE merchant_id = ? AND stock_as_of < ? AND status = 'active'
  `).get(merchantId, cutoff72h) as { c: number }).c;
  const missingAttrs = (db.prepare(`
    SELECT COUNT(DISTINCT p.id) as c
    FROM offer o
    JOIN variant v ON v.id = o.variant_id
    JOIN product p ON p.id = v.product_id
    WHERE o.merchant_id = ? AND NOT EXISTS (
      SELECT 1 FROM product_attribute pa WHERE pa.product_id = p.id AND pa.status = 'confirmed'
    )
  `).get(merchantId) as { c: number }).c;

  return {
    orders_to_pack: ordersToPack,
    open_returns: openReturns,
    stale_offers_hidden: staleOffers,
    products_missing_attributes: missingAttrs
  };
}

export function getQualityReport(merchantId: string | null) {
  const db = getDb();
  const m = merchantId ? getMerchantById(merchantId) : null;
  const merchants = m ? [m] : (db.prepare(`SELECT * FROM merchant ORDER BY trade_name ASC`).all() as unknown as MerchantRow[]);
  return merchants.map((row) => {
    const rel = computeReliability(row.total_orders, row.cancelled_orders, row.late_orders);
    const totalOffers = (db.prepare(`SELECT COUNT(*) as c FROM offer WHERE merchant_id = ?`).get(row.id) as { c: number }).c;
    const freshCutoff = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
    const freshOffers = (db.prepare(`SELECT COUNT(*) as c FROM offer WHERE merchant_id = ? AND stock_as_of >= ?`).get(row.id, freshCutoff) as { c: number }).c;
    return {
      merchant_id: row.id,
      trade_name: row.trade_name,
      status: row.status,
      total_orders: row.total_orders,
      cancelled_orders: row.cancelled_orders,
      late_orders: row.late_orders,
      reliability: rel,
      total_offers: totalOffers,
      fresh_offers: freshOffers
    };
  });
}

export function getAuditHistory(organizationId: string, isOperator: boolean) {
  const db = getDb();
  if (isOperator) {
    return db.prepare(`SELECT * FROM audit_event ORDER BY occurred_at DESC LIMIT 100`).all();
  }
  return db.prepare(`SELECT * FROM audit_event WHERE organization_id = ? ORDER BY occurred_at DESC LIMIT 100`).all(organizationId);
}
