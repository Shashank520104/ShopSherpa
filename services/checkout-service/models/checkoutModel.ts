import crypto from 'node:crypto';
import { withTransaction } from '../../../shared/db.ts';
import { AppError } from '../../../shared/errors.ts';
import { toPaise, toRupees } from '../../../shared/money.ts';
import { recordAudit } from '../../../shared/audit.ts';

const PAYMENT_WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET || 'shopsherpa_demo_webhook_secret';

export function signPaymentPayload(payloadStr: string): string {
  return crypto.createHmac('sha256', PAYMENT_WEBHOOK_SECRET).update(payloadStr).digest('hex');
}

export function approveQuote(params: {
  organizationId: string;
  buyerId: string;
  quoteIdOrNo: string;
  approvedTotal: number;
  addressId: string;
  paymentMethod: string;
  nowIso?: string;
}) {
  const { organizationId, buyerId, quoteIdOrNo, approvedTotal, addressId, paymentMethod, nowIso } = params;
  const nowDate = nowIso ? new Date(nowIso) : new Date();
  const nowStr = nowDate.toISOString();

  return withTransaction((db) => {
    const q = db.prepare(`
      SELECT q.*, o.price_paise as current_offer_price, o.merchant_id, o.sku, p.title as product_title
      FROM quote q
      JOIN offer o ON o.id = q.offer_id
      JOIN variant v ON v.id = o.variant_id
      JOIN product p ON p.id = v.product_id
      WHERE q.id = ? OR q.quote_no = ?
    `).get(quoteIdOrNo, quoteIdOrNo) as Record<string, any> | undefined;

    if (!q || q.buyer_id !== buyerId) {
      throw new AppError(404, 'QUOTE_NOT_FOUND', 'Quote not found');
    }
    if (q.status === 'ordered') {
      throw new AppError(409, 'ALREADY_ORDERED', 'This request was already answered');
    }

    const rules = db.prepare(`SELECT * FROM delivery_rule WHERE merchant_id = ?`).all(q.merchant_id) as Record<string, any>[];
    const matchedRule = rules.find((r) => q.deliver_to >= r.pin_start && q.deliver_to <= r.pin_end) || rules[0];
    const subtotal = Number(q.current_offer_price) * Number(q.quantity);
    let deliveryPaise = matchedRule ? Number(matchedRule.charge_paise) : 0;
    if (matchedRule && matchedRule.free_above_paise > 0 && subtotal >= matchedRule.free_above_paise) {
      deliveryPaise = 0;
    }
    const freshTotalPaise = subtotal + deliveryPaise;

    if (q.expires_at <= nowStr || q.status === 'expired') {
      throw new AppError(409, 'QUOTE_EXPIRED', 'Your quote has expired. Please refresh for a new price.', [], {
        old_total: toRupees(q.total_paise),
        new_total: toRupees(freshTotalPaise)
      });
    }

    if (freshTotalPaise !== q.total_paise) {
      throw new AppError(409, 'PRICE_CHANGED', `The price changed from ₹${toRupees(q.total_paise)} to ₹${toRupees(freshTotalPaise)} after your quote.`, [
        { name: 'quote.total', problem: 'approve the new total to continue' }
      ], {
        old_total: toRupees(q.total_paise),
        new_total: toRupees(freshTotalPaise)
      });
    }

    const approvedPaise = toPaise(approvedTotal);
    if (approvedPaise !== q.total_paise) {
      throw new AppError(409, 'PRICE_CHANGED', 'Approved total does not match the current quote total', [
        { name: 'approved_total', problem: 'must equal the quote total to the paisa' }
      ]);
    }

    const addr = db.prepare(`SELECT * FROM user_address WHERE id = ? AND user_id = ?`).get(addressId, buyerId) as Record<string, any> | undefined;
    if (!addr) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Delivery address not found');
    if (addr.pin_code !== q.deliver_to) {
      throw new AppError(422, 'PIN_MISMATCH', 'Address PIN code must match the quote PIN code');
    }

    const approvalId = crypto.randomUUID();
    const payId = crypto.randomUUID();
    const upiFeePaise = paymentMethod === 'upi' && q.total_paise > 200000 ? Math.round(q.total_paise * 0.004) : 0;

    db.prepare(`
      INSERT INTO approval (id, organization_id, quote_id, buyer_id, address_id, approved_total_paise, payment_method, shown_snapshot, status, version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', 1, ?, ?)
    `).run(approvalId, organizationId, q.id, buyerId, addr.id, approvedPaise, paymentMethod, JSON.stringify({ title: q.product_title, total_paise: q.total_paise, arrives: q.arrives_date }), nowStr, nowStr);

    db.prepare(`
      INSERT INTO payment_intent (id, organization_id, approval_id, quote_id, amount_paise, upi_fee_paise, method, status, redirect_url, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
    `).run(payId, organizationId, approvalId, q.id, approvedPaise, upiFeePaise, paymentMethod, `/payments/mock/${payId}`, nowStr, nowStr);

    db.prepare(`UPDATE quote SET status = 'approved', updated_at = ? WHERE id = ?`).run(nowStr, q.id);

    return {
      approval_id: approvalId,
      payment: {
        id: payId,
        status: 'pending',
        amount: toRupees(approvedPaise),
        upi_merchant_fee: toRupees(upiFeePaise),
        redirect_url: `/payments/mock/${payId}`
      }
    };
  });
}

export function declineQuote(buyerId: string, quoteIdOrNo: string) {
  return withTransaction((db) => {
    const q = db.prepare(`SELECT * FROM quote WHERE (id = ? OR quote_no = ?) AND buyer_id = ?`).get(quoteIdOrNo, quoteIdOrNo, buyerId) as Record<string, any> | undefined;
    if (!q) throw new AppError(404, 'QUOTE_NOT_FOUND', 'Quote not found');
    const nowStr = new Date().toISOString();
    db.prepare(`UPDATE quote SET status = 'cancelled', updated_at = ? WHERE id = ?`).run(nowStr, q.id);
    db.prepare(`UPDATE stock_reservation SET released_at = ? WHERE quote_id = ? AND released_at IS NULL`).run(nowStr, q.id);
    db.prepare(`UPDATE agent_spend SET state = 'released', updated_at = ? WHERE quote_id = ? AND state = 'open'`).run(nowStr, q.id);
    return { status: 'declined', stock_released: true };
  });
}

export function processPaymentWebhook(params: {
  rawBody: string;
  signature: string | string[] | undefined;
  body: Record<string, any>;
  requestId: string;
}) {
  const { rawBody, signature, body, requestId } = params;
  const expectedSig = signPaymentPayload(rawBody);
  const sigBuf = Buffer.from(String(signature || ''), 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new AppError(401, 'BAD_SIGNATURE', 'Invalid payment webhook signature');
  }

  const { event_id, payment_id, status, amount, timestamp } = body || {};
  if (timestamp && Math.abs(Date.now() - new Date(timestamp).getTime()) > 5 * 60 * 1000) {
    throw new AppError(401, 'STALE_WEBHOOK', 'Payment event timestamp is older than 5 minutes');
  }

  return withTransaction((db) => {
    const existingEvent = db.prepare(`SELECT * FROM payment_event WHERE provider_event_id = ?`).get(event_id) as Record<string, any> | undefined;
    if (existingEvent) {
      const existingOrder = db.prepare(`
        SELECT co.order_no FROM customer_order co
        JOIN payment_intent pi ON pi.quote_id = co.quote_id
        WHERE pi.id = ?
      `).get(existingEvent.payment_intent_id) as { order_no: string } | undefined;
      return { received: true, duplicate: true, order_no: existingOrder ? existingOrder.order_no : null };
    }

    const pi = db.prepare(`SELECT * FROM payment_intent WHERE id = ?`).get(payment_id) as Record<string, any> | undefined;
    if (!pi) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment intent not found');

    const receivedPaise = toPaise(amount);
    if (receivedPaise !== pi.amount_paise) {
      recordAudit({
        organizationId: pi.organization_id,
        actorId: 'payment_partner',
        action: 'payment.amount_mismatch',
        objectType: 'payment_intent',
        objectId: pi.id,
        after: { expected_paise: pi.amount_paise, received_paise: receivedPaise },
        requestId
      });
      throw new AppError(422, 'AMOUNT_MISMATCH', 'Payment amount does not match approved total');
    }

    const nowStr = new Date().toISOString();
    db.prepare(`
      INSERT INTO payment_event (id, organization_id, provider_event_id, payment_intent_id, status, amount_paise, signature, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), pi.organization_id, event_id, pi.id, status, receivedPaise, String(signature), rawBody, nowStr);

    if (status !== 'succeeded') {
      db.prepare(`UPDATE payment_intent SET status = 'failed', updated_at = ? WHERE id = ?`).run(nowStr, pi.id);
      return { received: true, order_no: null };
    }

    const q = db.prepare(`
      SELECT q.*, o.merchant_id, o.sku, o.stock, p.title, m.return_rule
      FROM quote q
      JOIN offer o ON o.id = q.offer_id
      JOIN variant v ON v.id = o.variant_id
      JOIN product p ON p.id = v.product_id
      JOIN merchant m ON m.id = o.merchant_id
      WHERE q.id = ?
    `).get(pi.quote_id) as Record<string, any>;

    const approval = db.prepare(`SELECT * FROM approval WHERE id = ?`).get(pi.approval_id) as Record<string, any>;
    const addr = db.prepare(`SELECT * FROM user_address WHERE id = ?`).get(approval.address_id) as Record<string, any>;

    const orderId = crypto.randomUUID();
    const orderNo = 'ORD-2026-' + crypto.randomInt(1000, 9999);
    const acceptBy = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

    db.prepare(`
      INSERT INTO customer_order (id, organization_id, order_no, quote_id, buyer_id, merchant_id, agent_profile_id, address_snapshot, snapshot_json, total_paise, upi_fee_paise, promised_date, accept_by, status, version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ordered', 1, ?, ?)
    `).run(
      orderId, pi.organization_id, orderNo, q.id, q.buyer_id, q.merchant_id, q.agent_profile_id,
      JSON.stringify(addr), JSON.stringify({ title: q.title, sku: q.sku, return_rule: q.return_rule, lines: JSON.parse(q.lines_json) }),
      pi.amount_paise, pi.upi_fee_paise, q.arrives_date, acceptBy, nowStr, nowStr
    );

    db.prepare(`
      INSERT INTO order_line (id, order_id, offer_id, sku, title, quantity, unit_price_paise, discount_paise, total_paise)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(crypto.randomUUID(), orderId, q.offer_id, q.sku, q.title, q.quantity, Math.round(pi.amount_paise / q.quantity), pi.amount_paise);

    const shipId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO shipment (id, organization_id, order_id, partner_name, tracking_no, state, last_event_at, created_at)
      VALUES (?, ?, ?, 'Delhivery Express', ?, 'ordered', ?, ?)
    `).run(shipId, pi.organization_id, orderId, 'TRK-' + crypto.randomInt(100000, 999999), nowStr, nowStr);

    db.prepare(`
      INSERT INTO shipment_event (id, shipment_id, state, description, location, event_time, created_at)
      VALUES (?, ?, 'ordered', 'Order confirmed and sent to merchant', ?, ?, ?)
    `).run(crypto.randomUUID(), shipId, addr.city, nowStr, nowStr);

    db.prepare(`UPDATE offer SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ?`).run(q.quantity, nowStr, q.offer_id);
    db.prepare(`UPDATE stock_reservation SET used_at = ? WHERE quote_id = ?`).run(nowStr, q.id);
    db.prepare(`UPDATE quote SET status = 'ordered', updated_at = ? WHERE id = ?`).run(nowStr, q.id);
    db.prepare(`UPDATE approval SET status = 'paid', updated_at = ? WHERE id = ?`).run(nowStr, approval.id);
    db.prepare(`UPDATE payment_intent SET status = 'succeeded', updated_at = ? WHERE id = ?`).run(nowStr, pi.id);

    if (q.agent_profile_id) {
      db.prepare(`UPDATE agent_spend SET state = 'spent', updated_at = ? WHERE quote_id = ?`).run(nowStr, q.id);
    }

    return { received: true, order_no: orderNo, order_id: orderId };
  });
}
