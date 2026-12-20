import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getDb, withTransaction } from '../../../shared/db.ts';
import { AppError } from '../../../shared/errors.ts';
import { toPaise, toRupees } from '../../../shared/money.ts';
import { serviceFetch } from '../../../shared/http.ts';
import type { HumanActor } from '../../../shared/types.ts';

const PRICING_URL = process.env.PRICING_URL || 'http://127.0.0.1:4005';

export function listRfqsForActor(actor: HumanActor): Record<string, any>[] {
  const db = getDb();
  if (actor.roles.includes('supplier_user')) {
    const m = db.prepare(`SELECT id FROM merchant WHERE organization_id = ?`).get(actor.organizationId) as { id: string } | undefined;
    if (!m) return [];
    const all = db.prepare(`SELECT * FROM rfq WHERE status != 'draft' ORDER BY created_at DESC`).all() as Record<string, any>[];
    return all.filter((r) => (JSON.parse(r.invited_merchant_ids || '[]') as string[]).includes(m.id));
  }
  return db.prepare(`SELECT * FROM rfq WHERE organization_id = ? ORDER BY created_at DESC`).all(actor.organizationId) as Record<string, any>[];
}

export function createRfq(organizationId: string, userId: string, payload: Record<string, any>) {
  const { title, specification, quantity, unit, delivery_places, required_by, answer_by, weights, invited_merchant_ids } = payload;
  if (!specification || Object.keys(specification).length < 3) {
    throw new AppError(422, 'INVALID_SPEC', 'Item specification must have at least 3 attributes');
  }
  if (!quantity || Number(quantity) <= 0) {
    throw new AppError(422, 'INVALID_QTY', 'Quantity must be above 0');
  }
  const places: Array<{ warehouse_name: string; pin_code: string; quantity: number }> = Array.isArray(delivery_places) ? delivery_places : [];
  const sumPlaces = places.reduce((acc, p) => acc + Number(p.quantity || 0), 0);
  if (places.length === 0 || sumPlaces !== Number(quantity)) {
    throw new AppError(422, 'INVALID_DELIVERY_PLACES', 'Delivery places quantities must sum to total quantity');
  }
  const w = weights || { price: 50, speed: 25, reliability: 25 };
  if (Number(w.price) + Number(w.speed) + Number(w.reliability) !== 100) {
    throw new AppError(422, 'INVALID_WEIGHTS', 'Weights must sum to 100');
  }
  if (!Array.isArray(invited_merchant_ids) || invited_merchant_ids.length < 2) {
    throw new AppError(422, 'MIN_SUPPLIERS', 'At least 2 active suppliers must be invited');
  }

  return withTransaction((db) => {
    const id = crypto.randomUUID();
    const rfqNo = 'RFQ-2026-' + crypto.randomInt(100, 999);
    const nowStr = new Date().toISOString();
    db.prepare(`
      INSERT INTO rfq (id, organization_id, rfq_no, requester_id, title, specification_json, quantity, unit, required_by, answer_by, weights_json, invited_merchant_ids, status, version, created_at, updated_at, created_by, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 1, ?, ?, ?, ?)
    `).run(id, organizationId, rfqNo, userId, title, JSON.stringify(specification), Number(quantity), unit || 'pieces', required_by, answer_by, JSON.stringify(w), JSON.stringify(invited_merchant_ids), nowStr, nowStr, userId, userId);

    for (const p of places) {
      db.prepare(`INSERT INTO rfq_delivery (id, rfq_id, warehouse_name, pin_code, quantity) VALUES (?, ?, ?, ?, ?)`)
        .run(crypto.randomUUID(), id, p.warehouse_name, p.pin_code, Number(p.quantity));
    }
    return db.prepare(`SELECT * FROM rfq WHERE id = ?`).get(id) as Record<string, any>;
  });
}

export function submitSupplierQuote(rfqIdOrNo: string, actor: HumanActor, payload: Record<string, any>) {
  const db = getDb();
  const rfq = db.prepare(`SELECT * FROM rfq WHERE id = ? OR rfq_no = ?`).get(rfqIdOrNo, rfqIdOrNo) as Record<string, any> | undefined;
  if (!rfq) throw new AppError(404, 'RFQ_NOT_FOUND', 'RFQ not found');

  const merchant = db.prepare(`SELECT * FROM merchant WHERE organization_id = ?`).get(actor.organizationId) as Record<string, any> | undefined;
  if (!merchant) throw new AppError(403, 'NOT_A_SUPPLIER', 'Supplier merchant profile required');

  const invited = JSON.parse(rfq.invited_merchant_ids || '[]') as string[];
  if (!invited.includes(merchant.id)) {
    throw new AppError(403, 'NOT_INVITED', 'Your organization is not invited to this RFQ');
  }

  const nowStr = payload.now || new Date().toISOString();
  const isLate = nowStr > rfq.answer_by ? 1 : 0;
  const prev = db.prepare(`SELECT MAX(version_no) as v FROM supplier_quote WHERE rfq_id = ? AND merchant_id = ?`).get(rfq.id, merchant.id) as { v: number | null } | undefined;
  const versionNo = (prev?.v || 0) + 1;
  const id = crypto.randomUUID();

  db.prepare(`
    INSERT INTO supplier_quote (id, rfq_id, merchant_id, version_no, quoted_quantity, unit_price_paise, freight_paise, delivery_days, warranty, moq, valid_until, submitted_at, is_late, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, rfq.id, merchant.id, versionNo,
    Number(payload.quoted_quantity || rfq.quantity),
    toPaise(payload.unit_price),
    toPaise(payload.freight || 0),
    Number(payload.delivery_days),
    payload.warranty || '1 year',
    Number(payload.moq || 1),
    payload.valid_until || rfq.required_by,
    nowStr,
    isLate,
    payload.notes || null
  );

  return db.prepare(`SELECT * FROM supplier_quote WHERE id = ?`).get(id) as Record<string, any>;
}

export async function getComparison(rfqIdOrNo: string, actor: HumanActor, nowIso?: string) {
  const db = getDb();
  const rfq = db.prepare(`SELECT * FROM rfq WHERE id = ? OR rfq_no = ?`).get(rfqIdOrNo, rfqIdOrNo) as Record<string, any> | undefined;
  if (!rfq || rfq.organization_id !== actor.organizationId) {
    throw new AppError(404, 'RFQ_NOT_FOUND', 'RFQ not found');
  }
  const nowStr = nowIso || new Date().toISOString();
  if (nowStr < rfq.answer_by) {
    throw new AppError(403, 'SEALED_UNTIL', `Quotations are sealed until ${rfq.answer_by}`, [], {
      sealed_until: rfq.answer_by
    });
  }

  const rawQuotes = db.prepare(`
    SELECT sq.*, m.trade_name as supplier_name, m.on_time_share
    FROM supplier_quote sq
    JOIN merchant m ON m.id = sq.merchant_id
    INNER JOIN (
      SELECT merchant_id, MAX(version_no) as max_v FROM supplier_quote WHERE rfq_id = ? GROUP BY merchant_id
    ) latest ON latest.merchant_id = sq.merchant_id AND latest.max_v = sq.version_no
    WHERE sq.rfq_id = ? AND (sq.is_late = 0 OR sq.late_approved = 1)
  `).all(rfq.id, rfq.id) as Record<string, any>[];

  if (rawQuotes.length === 0) {
    return { rfq: rfq.rfq_no, rfq_id: rfq.id, title: rfq.title, quantity: rfq.quantity, weights: JSON.parse(rfq.weights_json), quotes: [], required_days: 12 };
  }

  const reqDays = Math.max(1, Math.round((new Date(rfq.required_by).getTime() - new Date(rfq.answer_by).getTime()) / 86400000));
  const weights = JSON.parse(rfq.weights_json);

  const enriched: any[] = [];
  for (const sq of rawQuotes) {
    const costRes = await serviceFetch(`${PRICING_URL}/internal/pricing/business`, {
      method: 'POST',
      body: {
        quantity: rfq.quantity,
        unit_price_paise: sq.unit_price_paise,
        freight_paise: sq.freight_paise
      }
    });
    const c = costRes.data;
    enriched.push({
      supplier_quote_id: sq.id,
      merchant_id: sq.merchant_id,
      supplier: sq.supplier_name,
      unit_price: toRupees(sq.unit_price_paise),
      freight: toRupees(sq.freight_paise),
      landed_cost: toRupees(c.landed_before_gst_paise),
      landed_cost_paise: c.landed_before_gst_paise,
      gst: toRupees(c.gst_paise),
      gst_paise: c.gst_paise,
      total_with_gst: toRupees(c.total_with_gst_paise),
      total_with_gst_paise: c.total_with_gst_paise,
      per_unit: toRupees(c.per_unit_paise),
      days: sq.delivery_days,
      moq: sq.moq,
      warranty: sq.warranty,
      on_time_share: sq.on_time_share,
      partial_quantity: sq.quoted_quantity < rfq.quantity,
      meets_date: sq.delivery_days <= reqDays,
      date_note: sq.delivery_days <= reqDays ? 'Yes' : `${sq.delivery_days} days, required ${reqDays}`
    });
  }

  const lowestLanded = Math.min(...enriched.map((e) => e.landed_cost_paise));
  const shortestDays = Math.min(...enriched.map((e) => e.days));

  const scored = enriched.map((e) => {
    const pricePts = Math.round((weights.price * (lowestLanded / e.landed_cost_paise)) * 10) / 10;
    const speedPts = Math.round((weights.speed * (shortestDays / Math.max(1, e.days))) * 10) / 10;
    const relPts = Math.round((weights.reliability * e.on_time_share) * 10) / 10;
    const points = Math.round((pricePts + speedPts + relPts) * 10) / 10;
    return {
      ...e,
      price_points: pricePts,
      speed_points: speedPts,
      reliability_points: relPts,
      points
    };
  });

  return {
    rfq: rfq.rfq_no,
    rfq_id: rfq.id,
    title: rfq.title,
    quantity: rfq.quantity,
    required_days: reqDays,
    weights,
    quotes: scored
  };
}

function createPoFromAward(
  db: DatabaseSync,
  rfqId: string,
  awardId: string,
  chosen: { supplier_quote_id: string },
  quantity: number,
  nowStr: string
) {
  const poId = crypto.randomUUID();
  const poNo = 'PO-2026-' + crypto.randomInt(1000, 9999);
  const sq = db.prepare(`SELECT * FROM supplier_quote WHERE id = ?`).get(chosen.supplier_quote_id) as Record<string, any>;
  const award = db.prepare(`SELECT * FROM rfq_award WHERE id = ?`).get(awardId) as Record<string, any>;

  db.prepare(`
    INSERT INTO purchase_order (id, organization_id, po_no, rfq_id, merchant_id, supplier_quote_id, ordered_qty, unit_price_paise, freight_paise, gst_paise, total_paise, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?)
  `).run(
    poId, award.organization_id, poNo, rfqId, award.merchant_id, sq.id,
    quantity, sq.unit_price_paise, sq.freight_paise, award.gst_paise, award.total_with_gst_paise, nowStr
  );
  db.prepare(`UPDATE rfq SET status = 'ordered', updated_at = ? WHERE id = ?`).run(nowStr, rfqId);
  return db.prepare(`SELECT * FROM purchase_order WHERE id = ?`).get(poId) as Record<string, any>;
}

export async function recommendAward(
  rfqIdOrNo: string,
  actor: HumanActor,
  payload: { merchant_id?: string; reason?: string },
  nowIso?: string
) {
  const { merchant_id, reason } = payload;
  if (!reason || String(reason).trim().length < 10) {
    throw new AppError(422, 'REASON_REQUIRED', 'A reason of at least 10 characters is required');
  }
  const comp = await getComparison(rfqIdOrNo, actor, nowIso || '2026-12-20T00:00:00Z');
  const chosen = comp.quotes.find((q) => q.merchant_id === merchant_id);
  if (!chosen) throw new AppError(404, 'QUOTE_NOT_FOUND', 'Selected supplier quote not found');

  return withTransaction((db) => {
    const user = db.prepare(`SELECT spend_limit_paise FROM app_user WHERE id = ?`).get(actor.userId) as { spend_limit_paise: number } | undefined;
    const needsApproval = chosen.total_with_gst_paise > (user?.spend_limit_paise || 0);
    const awardId = crypto.randomUUID();
    const nowStr = new Date().toISOString();

    db.prepare(`
      INSERT INTO rfq_award (id, organization_id, rfq_id, merchant_id, supplier_quote_id, landed_cost_paise, gst_paise, total_with_gst_paise, reason, recommended_by, approval_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      awardId, actor.organizationId, comp.rfq_id, chosen.merchant_id, chosen.supplier_quote_id,
      chosen.landed_cost_paise, chosen.gst_paise, chosen.total_with_gst_paise,
      reason, actor.userId, needsApproval ? 'pending' : 'approved', nowStr
    );

    if (needsApproval) {
      db.prepare(`UPDATE rfq SET status = 'recommended', updated_at = ? WHERE id = ?`).run(nowStr, comp.rfq_id);
      return {
        status: 'pending_approval',
        award_id: awardId,
        total_with_gst: chosen.total_with_gst,
        message: 'Amount exceeds your limit. Approval requested and no order sent yet.'
      };
    }

    const po = createPoFromAward(db, comp.rfq_id, awardId, chosen, comp.quantity, nowStr);
    return { status: 'ordered', award_id: awardId, purchase_order: po };
  });
}

export function decideApproval(awardId: string, actor: HumanActor, payload: { decision?: string; comment?: string }) {
  const { decision, comment } = payload;
  return withTransaction((db) => {
    const award = db.prepare(`SELECT * FROM rfq_award WHERE id = ? AND organization_id = ?`).get(awardId, actor.organizationId) as Record<string, any> | undefined;
    if (!award) throw new AppError(404, 'APPROVAL_NOT_FOUND', 'Approval request not found');
    if (award.recommended_by === actor.userId) {
      throw new AppError(403, 'CANNOT_SELF_APPROVE', 'Requester cannot approve their own purchase request');
    }
    if (decision === 'reject' && (!comment || !comment.trim())) {
      throw new AppError(422, 'COMMENT_REQUIRED', 'Comment is required when rejecting');
    }

    const nowStr = new Date().toISOString();
    if (decision === 'reject') {
      db.prepare(`UPDATE rfq_award SET approval_status = 'rejected', approver_id = ?, approval_comment = ?, decided_at = ? WHERE id = ?`)
        .run(actor.userId, comment ?? null, nowStr, award.id);
      db.prepare(`UPDATE rfq SET status = 'rejected', updated_at = ? WHERE id = ?`).run(nowStr, award.rfq_id);
      return { status: 'rejected', award_id: award.id };
    }

    db.prepare(`UPDATE rfq_award SET approval_status = 'approved', approver_id = ?, approval_comment = ?, decided_at = ? WHERE id = ?`)
      .run(actor.userId, comment || 'Approved', nowStr, award.id);

    const rfq = db.prepare(`SELECT * FROM rfq WHERE id = ?`).get(award.rfq_id) as Record<string, any>;
    const po = createPoFromAward(db, rfq.id, award.id, { supplier_quote_id: award.supplier_quote_id }, rfq.quantity, nowStr);
    return { status: 'approved', purchase_order: po };
  });
}

export function listPendingApprovals(organizationId: string): Record<string, any>[] {
  return getDb().prepare(`
    SELECT a.*, r.rfq_no, r.title as rfq_title, r.quantity, m.trade_name as supplier_name, u.full_name as requester_name
    FROM rfq_award a
    JOIN rfq r ON r.id = a.rfq_id
    JOIN merchant m ON m.id = a.merchant_id
    JOIN app_user u ON u.id = a.recommended_by
    WHERE a.organization_id = ?
    ORDER BY a.created_at DESC
  `).all(organizationId) as Record<string, any>[];
}

export function listPurchaseOrders(organizationId: string): Record<string, any>[] {
  const db = getDb();
  const pos = db.prepare(`
    SELECT po.*, r.rfq_no, r.title, m.trade_name as supplier_name
    FROM purchase_order po
    JOIN rfq r ON r.id = po.rfq_id
    JOIN merchant m ON m.id = po.merchant_id
    WHERE po.organization_id = ?
    ORDER BY po.created_at DESC
  `).all(organizationId) as Record<string, any>[];

  return pos.map((po) => {
    const receipts = db.prepare(`SELECT * FROM goods_receipt WHERE purchase_order_id = ? ORDER BY received_at ASC`).all(po.id);
    const invoices = db.prepare(`SELECT * FROM supplier_invoice WHERE purchase_order_id = ? ORDER BY created_at DESC`).all(po.id);
    return { ...po, receipts, invoices };
  });
}

export function recordGoodsReceipt(poIdOrNo: string, actor: HumanActor, payload: Record<string, any>) {
  const { received_qty, accepted_qty, rejected_qty, notes } = payload;
  return withTransaction((db) => {
    const po = db.prepare(`SELECT * FROM purchase_order WHERE (id = ? OR po_no = ?) AND organization_id = ?`).get(poIdOrNo, poIdOrNo, actor.organizationId) as Record<string, any> | undefined;
    if (!po) throw new AppError(404, 'PO_NOT_FOUND', 'Purchase order not found');
    const id = crypto.randomUUID();
    const nowStr = new Date().toISOString();
    db.prepare(`
      INSERT INTO goods_receipt (id, organization_id, purchase_order_id, received_qty, accepted_qty, rejected_qty, notes, received_by, received_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, actor.organizationId, po.id, Number(received_qty), Number(accepted_qty), Number(rejected_qty || 0), notes || '', actor.userId, nowStr);

    const totalAccepted = (db.prepare(`SELECT COALESCE(SUM(accepted_qty), 0) as total FROM goods_receipt WHERE purchase_order_id = ?`).get(po.id) as { total: number }).total;
    const nextStatus = totalAccepted >= po.ordered_qty ? 'received' : 'partially_received';
    db.prepare(`UPDATE purchase_order SET status = ? WHERE id = ?`).run(nextStatus, po.id);
    return { receipt_id: id, total_accepted: totalAccepted, status: nextStatus };
  });
}

export function matchSupplierInvoice(poIdOrNo: string, actor: HumanActor, payload: Record<string, any>) {
  const { invoice_no, invoiced_qty, unit_price } = payload;
  return withTransaction((db) => {
    const po = db.prepare(`SELECT * FROM purchase_order WHERE (id = ? OR po_no = ?) AND organization_id = ?`).get(poIdOrNo, poIdOrNo, actor.organizationId) as Record<string, any> | undefined;
    if (!po) throw new AppError(404, 'PO_NOT_FOUND', 'Purchase order not found');
    const totalAccepted = (db.prepare(`SELECT COALESCE(SUM(accepted_qty), 0) as total FROM goods_receipt WHERE purchase_order_id = ?`).get(po.id) as { total: number }).total;
    const invQty = Number(invoiced_qty);
    const unitPaise = unit_price !== undefined ? toPaise(unit_price) : Number(po.unit_price_paise);
    const diffQty = invQty - totalAccepted;
    const diffPaise = diffQty * unitPaise;
    const matchStatus = diffQty === 0 && unitPaise === po.unit_price_paise ? 'matched' : 'mismatch';

    const invTotalPaise = invQty * unitPaise + Number(po.freight_paise);
    const gstPaise = Math.round(invTotalPaise * 0.18);

    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO supplier_invoice (id, organization_id, purchase_order_id, invoice_no, invoiced_qty, unit_price_paise, freight_paise, gst_paise, total_paise, match_status, diff_qty, diff_paise, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, actor.organizationId, po.id, invoice_no, invQty, unitPaise, po.freight_paise, gstPaise, invTotalPaise + gstPaise, matchStatus, diffQty, diffPaise, new Date().toISOString());

    return {
      invoice_id: id,
      match_status: matchStatus,
      ordered_qty: po.ordered_qty,
      accepted_qty: totalAccepted,
      invoiced_qty: invQty,
      diff_qty: diffQty,
      diff_amount: toRupees(diffPaise),
      currency: 'INR'
    };
  });
}

export function getSourcingReport(organizationId: string) {
  const db = getDb();
  const totalSpendPaise = (db.prepare(`SELECT COALESCE(SUM(total_paise), 0) as s FROM purchase_order WHERE organization_id = ?`).get(organizationId) as { s: number }).s;
  const poCount = (db.prepare(`SELECT COUNT(*) as c FROM purchase_order WHERE organization_id = ?`).get(organizationId) as { c: number }).c;
  const rfqCount = (db.prepare(`SELECT COUNT(*) as c FROM rfq WHERE organization_id = ?`).get(organizationId) as { c: number }).c;
  return {
    total_spend: toRupees(totalSpendPaise),
    currency: 'INR',
    purchase_orders: poCount,
    rfqs: rfqCount
  };
}
