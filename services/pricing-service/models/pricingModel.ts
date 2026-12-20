import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getDb, withTransaction } from '../../../shared/db.ts';
import { AppError } from '../../../shared/errors.ts';
import { toRupees } from '../../../shared/money.ts';

export function calculateBusinessCost(params: {
  quantity: number;
  unitPricePaise: number;
  freightPaise: number;
  gstRate?: number;
}) {
  const { quantity, unitPricePaise, freightPaise, gstRate = 0.18 } = params;
  const itemTotalPaise = Math.round(quantity * unitPricePaise);
  const landedBeforeGstPaise = itemTotalPaise + Math.round(freightPaise);
  const gstPaise = Math.round(landedBeforeGstPaise * gstRate);
  const totalWithGstPaise = landedBeforeGstPaise + gstPaise;
  return {
    item_total_paise: itemTotalPaise,
    freight_paise: Math.round(freightPaise),
    landed_before_gst_paise: landedBeforeGstPaise,
    gst_paise: gstPaise,
    total_with_gst_paise: totalWithGstPaise,
    per_unit_paise: Math.round(landedBeforeGstPaise / quantity)
  };
}

function getEffectiveStepPrice(db: DatabaseSync, offerId: string, basePricePaise: number, quantity: number): number {
  const steps = db.prepare(`SELECT * FROM price_step WHERE offer_id = ? AND min_qty <= ? ORDER BY min_qty DESC LIMIT 1`).all(offerId, quantity) as Record<string, any>[];
  return steps.length > 0 ? Number(steps[0].unit_price_paise) : basePricePaise;
}

function computeOfferPriceAndDelivery(
  db: DatabaseSync,
  offer: { id: string; merchant_id: string; price_paise: number },
  quantity: number,
  deliverTo: string,
  buyerType: string = 'consumer',
  nowDate: Date = new Date()
) {
  const rules = db.prepare(`SELECT * FROM delivery_rule WHERE merchant_id = ?`).all(offer.merchant_id) as Record<string, any>[];
  const matched = deliverTo ? rules.find((r) => deliverTo >= r.pin_start && deliverTo <= r.pin_end) : rules[0];
  if (deliverTo && rules.length > 0 && !matched) {
    throw new AppError(422, 'AREA_NOT_SERVED', `Merchant does not deliver to PIN ${deliverTo}`);
  }
  const unitPricePaise = getEffectiveStepPrice(db, offer.id, offer.price_paise, quantity);
  const itemSubtotal = unitPricePaise * quantity;
  let deliveryPaise = matched ? Number(matched.charge_paise) : 0;
  if (matched && matched.free_above_paise > 0 && itemSubtotal >= matched.free_above_paise) {
    deliveryPaise = 0;
  }
  const packing = matched ? Number(matched.packing_days) : 1;
  const travel = matched ? Number(matched.travel_days) : 1;
  const arrives = new Date(nowDate.getTime() + (packing + travel) * 86400000).toISOString().slice(0, 10);
  const lines = [
    { name: 'item', amount_paise: itemSubtotal },
    { name: 'delivery', amount_paise: deliveryPaise }
  ];
  let totalPaise = itemSubtotal + deliveryPaise;
  if (buyerType === 'business') {
    const gstPaise = Math.round(totalPaise * 0.18);
    lines.push({ name: 'gst_18_pct', amount_paise: gstPaise });
    totalPaise += gstPaise;
  }
  return { lines, totalPaise, arrives, unitPricePaise, deliveryPaise };
}

export function createQuote(params: {
  organizationId: string;
  buyerId: string;
  agentProfileId?: string | null;
  offerId: string;
  quantity: number;
  deliverTo: string;
  buyerType?: string;
  nowIso?: string;
}): Record<string, any> {
  const { organizationId, buyerId, agentProfileId = null, offerId, quantity, deliverTo, buyerType = 'consumer', nowIso } = params;
  const nowDate = nowIso ? new Date(nowIso) : new Date();
  const nowStr = nowDate.toISOString();

  return withTransaction((db) => {
    const offer = db.prepare(`
      SELECT o.*, v.product_id, p.category_id, p.title, m.trade_name as seller_name, m.status as merchant_status, m.return_rule as merchant_return_rule
      FROM offer o
      JOIN variant v ON v.id = o.variant_id
      JOIN product p ON p.id = v.product_id
      JOIN merchant m ON m.id = o.merchant_id
      WHERE o.id = ?
    `).get(offerId) as Record<string, any> | undefined;

    if (!offer || offer.status !== 'active' || offer.merchant_status !== 'active') {
      throw new AppError(404, 'OFFER_NOT_FOUND', 'Offer is not active');
    }
    if (quantity < offer.moq) {
      throw new AppError(422, 'BELOW_MOQ', `Minimum order quantity is ${offer.moq}`);
    }

    const ageHours = (nowDate.getTime() - new Date(offer.stock_as_of).getTime()) / 3600000;
    if (ageHours > 72) {
      throw new AppError(422, 'STALE_STOCK', 'Stock information is older than 72 hours');
    }

    const activeRes = db.prepare(`
      SELECT COALESCE(SUM(quantity), 0) as reserved_qty, MAX(expires_at) as latest_exp
      FROM stock_reservation
      WHERE offer_id = ? AND expires_at > ? AND released_at IS NULL AND used_at IS NULL
    `).get(offerId, nowStr) as { reserved_qty: number; latest_exp: string | null };

    const available = Number(offer.stock) - (activeRes.reserved_qty || 0);
    if (offer.stock < quantity) {
      throw new AppError(409, 'OUT_OF_STOCK', 'Not enough stock available');
    }
    if (available < quantity) {
      throw new AppError(409, 'RESERVED', `Reserved by another buyer until ${activeRes.latest_exp}`);
    }

    const calc = computeOfferPriceAndDelivery(
      db,
      { id: String(offer.id), merchant_id: String(offer.merchant_id), price_paise: Number(offer.price_paise) },
      quantity,
      deliverTo,
      buyerType,
      nowDate
    );

    if (agentProfileId) {
      const profile = db.prepare(`SELECT * FROM agent_profile WHERE id = ?`).get(agentProfileId) as Record<string, any> | undefined;
      if (!profile || profile.revoked_at || profile.expires_at <= nowStr) {
        throw new AppError(401, 'PROFILE_INACTIVE', 'Agent profile is inactive or expired');
      }
      const allowedCats: string[] = JSON.parse(profile.category_ids);
      if (!allowedCats.includes(offer.category_id)) {
        throw new AppError(403, 'CATEGORY_NOT_ALLOWED', 'This category is not permitted in the agent profile');
      }
      if (calc.totalPaise > profile.per_order_paise) {
        throw new AppError(403, 'ORDER_LIMIT', `${toRupees(calc.totalPaise)} is above the limit of ${toRupees(profile.per_order_paise)} for one order.`, [
          { name: 'quote_id', problem: 'choose a cheaper offer, or ask the user to change the limit' }
        ]);
      }
      const monthKey = nowStr.slice(0, 7);
      const usedAndOpen = (db.prepare(`
        SELECT COALESCE(SUM(amount_paise), 0) as total
        FROM agent_spend
        WHERE agent_profile_id = ? AND spend_month = ? AND state IN ('open', 'spent')
      `).get(agentProfileId, monthKey) as { total: number }).total;

      if (usedAndOpen + calc.totalPaise > profile.monthly_paise) {
        throw new AppError(403, 'MONTHLY_LIMIT', 'Monthly spending limit for this agent would be exceeded');
      }
    }

    const quoteId = crypto.randomUUID();
    const quoteNo = 'Q-' + crypto.randomInt(1000, 9999);
    const expiresAt = new Date(nowDate.getTime() + 15 * 60 * 1000).toISOString();
    const contentHash = crypto.createHash('sha256').update(`${offerId}:${quantity}:${calc.totalPaise}:${deliverTo}`).digest('hex').slice(0, 16);

    db.prepare(`
      INSERT INTO quote (id, organization_id, quote_no, buyer_id, agent_profile_id, offer_id, quantity, deliver_to, buyer_type, lines_json, total_paise, arrives_date, stock_confirmed, freshness_note, content_hash, expires_at, status, version, created_at, updated_at, created_by, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'quoted', 1, ?, ?, ?, ?)
    `).run(
      quoteId, organizationId, quoteNo, buyerId, agentProfileId, offerId, quantity, deliverTo, buyerType,
      JSON.stringify(calc.lines), calc.totalPaise, calc.arrives,
      ageHours > 4 ? 'Stock to be confirmed' : 'Stock confirmed',
      contentHash, expiresAt, nowStr, nowStr, buyerId, buyerId
    );

    db.prepare(`
      INSERT INTO stock_reservation (id, organization_id, offer_id, quote_id, quantity, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), organizationId, offerId, quoteId, quantity, expiresAt, nowStr);

    if (agentProfileId) {
      db.prepare(`
        INSERT INTO agent_spend (id, organization_id, agent_profile_id, quote_id, amount_paise, spend_month, state, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)
      `).run(crypto.randomUUID(), organizationId, agentProfileId, quoteId, calc.totalPaise, nowStr.slice(0, 7), nowStr, nowStr);
    }

    return db.prepare(`SELECT * FROM quote WHERE id = ?`).get(quoteId) as Record<string, any>;
  });
}

export function getQuoteDetail(quoteId: string, nowIso?: string) {
  const db = getDb();
  const q = db.prepare(`
    SELECT q.*, o.price_paise as current_offer_price_paise, o.stock as current_stock, o.merchant_id, o.sku,
           v.label as variant_label, p.title as product_title, m.trade_name as seller_name, m.return_rule as merchant_return_rule,
           ap.agent_app_id, aa.name as agent_name
    FROM quote q
    JOIN offer o ON o.id = q.offer_id
    JOIN variant v ON v.id = o.variant_id
    JOIN product p ON p.id = v.product_id
    JOIN merchant m ON m.id = o.merchant_id
    LEFT JOIN agent_profile ap ON ap.id = q.agent_profile_id
    LEFT JOIN agent_app aa ON aa.id = ap.agent_app_id
    WHERE q.id = ? OR q.quote_no = ?
  `).get(quoteId, quoteId) as Record<string, any> | undefined;
  if (!q) return null;

  const nowDate = nowIso ? new Date(nowIso) : new Date();
  const nowStr = nowDate.toISOString();
  const calc = computeOfferPriceAndDelivery(
    db,
    { id: String(q.offer_id), merchant_id: String(q.merchant_id), price_paise: Number(q.current_offer_price_paise) },
    Number(q.quantity),
    String(q.deliver_to),
    String(q.buyer_type),
    nowDate
  );
  const priceChanged = calc.totalPaise !== q.total_paise;
  const expired = q.expires_at <= nowStr || q.status === 'expired';

  return { quote: q, current_total_paise: calc.totalPaise, price_changed: priceChanged, expired };
}

export function refreshQuote(oldQuoteId: string, nowIso?: string) {
  const db = getDb();
  const oldQ = db.prepare(`SELECT * FROM quote WHERE id = ? OR quote_no = ?`).get(oldQuoteId, oldQuoteId) as Record<string, any> | undefined;
  if (!oldQ) throw new AppError(404, 'QUOTE_NOT_FOUND', 'Quote not found');

  const nowStr = nowIso || new Date().toISOString();
  db.prepare(`UPDATE stock_reservation SET released_at = ? WHERE quote_id = ? AND released_at IS NULL`).run(nowStr, oldQ.id);
  db.prepare(`UPDATE quote SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'quoted'`).run(nowStr, oldQ.id);
  db.prepare(`UPDATE agent_spend SET state = 'released', updated_at = ? WHERE quote_id = ? AND state = 'open'`).run(nowStr, oldQ.id);

  const newQ = createQuote({
    organizationId: oldQ.organization_id,
    buyerId: oldQ.buyer_id,
    agentProfileId: oldQ.agent_profile_id,
    offerId: oldQ.offer_id,
    quantity: oldQ.quantity,
    deliverTo: oldQ.deliver_to,
    buyerType: oldQ.buyer_type,
    nowIso: nowStr
  });
  db.prepare(`UPDATE quote SET replaces_quote_id = ? WHERE id = ?`).run(oldQ.id, newQ.id);
  return { oldQuote: oldQ, newQuote: db.prepare(`SELECT * FROM quote WHERE id = ?`).get(newQ.id) as Record<string, any> };
}
