import crypto from 'node:crypto';
import { getDb, withTransaction } from '../../../shared/db.ts';
import { AppError } from '../../../shared/errors.ts';
import { toPaise, toRupees } from '../../../shared/money.ts';
import type { HumanActor } from '../../../shared/types.ts';

export function computePartRefundPaise(
  unitPricePaise: number,
  totalDiscountPaise: number,
  totalQty: number,
  returnedQty: number
): number {
  const discountPerUnit = Math.round(totalDiscountPaise / totalQty);
  return (unitPricePaise - discountPerUnit) * returnedQty;
}

export function listOrdersForActor(actor: HumanActor): Record<string, any>[] {
  const db = getDb();
  if (actor.roles.includes('merchant_owner') || actor.roles.includes('catalogue_manager')) {
    const m = db.prepare(`SELECT id FROM merchant WHERE organization_id = ?`).get(actor.organizationId) as { id: string } | undefined;
    if (!m) return [];
    return db.prepare(`
      SELECT co.*, m.trade_name as merchant_name, u.full_name as buyer_name,
             s.tracking_no, s.partner_name, s.state as shipment_state
      FROM customer_order co
      JOIN merchant m ON m.id = co.merchant_id
      JOIN app_user u ON u.id = co.buyer_id
      LEFT JOIN shipment s ON s.order_id = co.id
      WHERE co.merchant_id = ?
      ORDER BY co.promised_date ASC, co.created_at DESC
    `).all(m.id) as Record<string, any>[];
  }
  return db.prepare(`
    SELECT co.*, m.trade_name as merchant_name,
           s.tracking_no, s.partner_name, s.state as shipment_state
    FROM customer_order co
    JOIN merchant m ON m.id = co.merchant_id
    LEFT JOIN shipment s ON s.order_id = co.id
    WHERE co.buyer_id = ?
    ORDER BY co.created_at DESC
  `).all(actor.userId) as Record<string, any>[];
}

export function getOrderDetail(orderNo: string, actor: HumanActor) {
  const db = getDb();
  const ord = db.prepare(`
    SELECT co.*, m.trade_name as merchant_name, m.organization_id as merchant_org_id
    FROM customer_order co
    JOIN merchant m ON m.id = co.merchant_id
    WHERE co.order_no = ? OR co.id = ?
  `).get(orderNo, orderNo) as Record<string, any> | undefined;

  if (!ord) return null;
  const isOp = actor.roles.includes('platform_operator');
  const isBuyer = ord.buyer_id === actor.userId;
  const isMerchant =
    ord.merchant_org_id === actor.organizationId &&
    (actor.roles.includes('merchant_owner') || actor.roles.includes('catalogue_manager'));
  if (!isOp && !isBuyer && !isMerchant) {
    return null;
  }

  const lines = db.prepare(`SELECT * FROM order_line WHERE order_id = ?`).all(ord.id) as Record<string, any>[];
  const shipment = db.prepare(`SELECT * FROM shipment WHERE order_id = ?`).get(ord.id) as Record<string, any> | undefined;
  const events = shipment
    ? (db.prepare(`SELECT * FROM shipment_event WHERE shipment_id = ? ORDER BY event_time DESC`).all(shipment.id) as Record<string, any>[])
    : [];
  const returns = db.prepare(`SELECT * FROM return_request WHERE order_id = ? ORDER BY created_at DESC`).all(ord.id) as Record<string, any>[];
  const refunds = db.prepare(`SELECT * FROM refund WHERE order_id = ? ORDER BY created_at DESC`).all(ord.id) as Record<string, any>[];

  return { order: ord, lines, shipment, events, returns, refunds };
}

export function merchantAdvanceOrder(
  orderNo: string,
  actor: HumanActor,
  payload: { action?: string; tracking_no?: string }
) {
  const { action, tracking_no } = payload;
  return withTransaction((db) => {
    const ord = db.prepare(`
      SELECT co.*, m.organization_id as merchant_org_id
      FROM customer_order co
      JOIN merchant m ON m.id = co.merchant_id
      WHERE co.order_no = ? OR co.id = ?
    `).get(orderNo, orderNo) as Record<string, any> | undefined;

    if (!ord || ord.merchant_org_id !== actor.organizationId) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');
    }

    const nowStr = new Date().toISOString();
    let nextStatus = ord.status;
    let shipState: string | null = null;

    if (action === 'accept' && ord.status === 'ordered') {
      nextStatus = 'accepted';
      shipState = 'accepted';
    } else if (action === 'pack' && ['ordered', 'accepted'].includes(ord.status)) {
      nextStatus = 'packed';
      shipState = 'packed';
    } else if (action === 'ship' && ['accepted', 'packed'].includes(ord.status)) {
      if (!tracking_no) throw new AppError(422, 'TRACKING_REQUIRED', 'A tracking number is needed before shipping');
      nextStatus = 'on_the_way';
      shipState = 'in_transit';
      db.prepare(`UPDATE shipment SET tracking_no = ? WHERE order_id = ?`).run(tracking_no, ord.id);
    } else if (action === 'deliver') {
      nextStatus = 'delivered';
      shipState = 'delivered';
    } else {
      throw new AppError(409, 'INVALID_TRANSITION', `Cannot ${action} order in status ${ord.status}`);
    }

    db.prepare(`UPDATE customer_order SET status = ?, version = version + 1, updated_at = ? WHERE id = ?`).run(nextStatus, nowStr, ord.id);
    const ship = db.prepare(`SELECT * FROM shipment WHERE order_id = ?`).get(ord.id) as Record<string, any> | undefined;
    if (ship && shipState) {
      db.prepare(`UPDATE shipment SET state = ?, last_event_at = ? WHERE id = ?`).run(shipState, nowStr, ship.id);
      db.prepare(`
        INSERT INTO shipment_event (id, shipment_id, state, description, location, event_time, created_at)
        VALUES (?, ?, ?, ?, 'Merchant hub', ?, ?)
      `).run(crypto.randomUUID(), ship.id, shipState, `Order ${String(nextStatus).replace(/_/g, ' ')}`, nowStr, nowStr);
    }

    return db.prepare(`SELECT * FROM customer_order WHERE id = ?`).get(ord.id);
  });
}

export function recordShipmentEvent(
  orderNo: string,
  payload: { state: string; description?: string; location?: string; event_time?: string }
) {
  const { state, description, location, event_time } = payload;
  return withTransaction((db) => {
    const ord = db.prepare(`SELECT * FROM customer_order WHERE order_no = ? OR id = ?`).get(orderNo, orderNo) as Record<string, any> | undefined;
    if (!ord) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');
    const ship = db.prepare(`SELECT * FROM shipment WHERE order_id = ?`).get(ord.id) as Record<string, any> | undefined;
    if (!ship) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Shipment not found');

    const nowStr = new Date().toISOString();
    const evtTime = event_time || nowStr;
    db.prepare(`
      INSERT INTO shipment_event (id, shipment_id, state, description, location, event_time, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), ship.id, state, description || state, location || '', evtTime, nowStr);

    const latest = db.prepare(`
      SELECT * FROM shipment_event WHERE shipment_id = ? ORDER BY event_time DESC LIMIT 1
    `).get(ship.id) as { state: string; event_time: string } | undefined;

    const mapToOrder: Record<string, string> = {
      ordered: 'ordered',
      accepted: 'accepted',
      packed: 'packed',
      handed_over: 'on_the_way',
      in_transit: 'on_the_way',
      out_for_delivery: 'out_for_delivery',
      delivered: 'delivered'
    };

    const effectiveState = latest ? latest.state : state;
    db.prepare(`UPDATE shipment SET state = ?, last_event_at = ? WHERE id = ?`).run(effectiveState, latest!.event_time, ship.id);
    if (mapToOrder[effectiveState]) {
      db.prepare(`UPDATE customer_order SET status = ?, updated_at = ? WHERE id = ?`).run(mapToOrder[effectiveState], nowStr, ord.id);
    }

    return { state: effectiveState, event_time: latest!.event_time };
  });
}

export function cancelOrder(orderNo: string, actor: HumanActor) {
  return withTransaction((db) => {
    const ord = db.prepare(`SELECT * FROM customer_order WHERE (order_no = ? OR id = ?) AND buyer_id = ?`).get(orderNo, orderNo, actor.userId) as Record<string, any> | undefined;
    if (!ord) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');
    if (['on_the_way', 'out_for_delivery', 'delivered'].includes(ord.status)) {
      throw new AppError(409, 'PARCEL_ALREADY_SHIPPED', 'Parcel has already left. Please request a return instead.', [], {
        next_step: 'request_return'
      });
    }
    const nowStr = new Date().toISOString();
    db.prepare(`UPDATE customer_order SET status = 'cancelled', updated_at = ? WHERE id = ?`).run(nowStr, ord.id);
    return { status: 'cancelled', order_no: ord.order_no };
  });
}

export function createReturnRequest(orderNo: string, actor: HumanActor, payload: Record<string, any>) {
  return withTransaction((db) => {
    const ord = db.prepare(`SELECT * FROM customer_order WHERE (order_no = ? OR id = ?) AND buyer_id = ?`).get(orderNo, orderNo, actor.userId) as Record<string, any> | undefined;
    if (!ord) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');

    const retId = crypto.randomUUID();
    const nowStr = new Date().toISOString();
    db.prepare(`
      INSERT INTO return_request (id, organization_id, order_id, buyer_id, reason, fault_type, solution, photos_json, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?)
    `).run(
      retId, ord.organization_id, ord.id, actor.userId,
      payload.reason || 'Arrived damaged',
      payload.fault_type || 'seller_fault',
      payload.solution || 'replace',
      JSON.stringify(payload.photos || []),
      nowStr, nowStr
    );

    const lines = db.prepare(`SELECT * FROM order_line WHERE order_id = ?`).all(ord.id) as Record<string, any>[];
    if (lines[0]) {
      db.prepare(`
        INSERT INTO return_line (id, return_request_id, order_line_id, quantity)
        VALUES (?, ?, ?, ?)
      `).run(crypto.randomUUID(), retId, lines[0].id, Number(payload.quantity || 1));
    }

    return db.prepare(`SELECT * FROM return_request WHERE id = ?`).get(retId);
  });
}

export function issueRefund(
  orderNo: string,
  actor: HumanActor,
  payload: { amount: number; return_request_id?: string }
) {
  const { amount, return_request_id } = payload;
  return withTransaction((db) => {
    const ord = db.prepare(`
      SELECT co.*, m.organization_id as merchant_org_id
      FROM customer_order co
      JOIN merchant m ON m.id = co.merchant_id
      WHERE co.order_no = ? OR co.id = ?
    `).get(orderNo, orderNo) as Record<string, any> | undefined;
    if (!ord) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');

    const isOp = actor.roles.includes('platform_operator');
    const isMerchant = ord.merchant_org_id === actor.organizationId;
    if (!isOp && !isMerchant) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');

    const reqPaise = toPaise(amount);
    const prevSum = (db.prepare(`
      SELECT COALESCE(SUM(amount_paise), 0) as total
      FROM refund WHERE order_id = ? AND status != 'failed'
    `).get(ord.id) as { total: number }).total;

    if (prevSum + reqPaise > ord.total_paise) {
      const possible = toRupees(ord.total_paise - prevSum);
      throw new AppError(422, 'REFUND_TOO_HIGH', `Refund exceeds remaining payment. Maximum possible: ₹${possible}`, [], {
        possible
      });
    }

    const refId = crypto.randomUUID();
    const nowStr = new Date().toISOString();
    db.prepare(`
      INSERT INTO refund (id, organization_id, order_id, return_request_id, amount_paise, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'completed', ?, ?)
    `).run(refId, ord.organization_id, ord.id, return_request_id || null, reqPaise, nowStr, nowStr);

    if (return_request_id) {
      db.prepare(`UPDATE return_request SET status = 'completed', updated_at = ? WHERE id = ?`).run(nowStr, return_request_id);
    }

    return {
      refund_id: refId,
      amount: toRupees(reqPaise),
      status: 'completed'
    };
  });
}

export function listMerchantReturns(actor: HumanActor) {
  const db = getDb();
  const m = db.prepare(`SELECT id FROM merchant WHERE organization_id = ?`).get(actor.organizationId) as { id: string } | undefined;
  if (!m) return [];
  return db.prepare(`
    SELECT r.*, co.order_no, co.total_paise, u.full_name as buyer_name
    FROM return_request r
    JOIN customer_order co ON co.id = r.order_id
    JOIN app_user u ON u.id = r.buyer_id
    WHERE co.merchant_id = ?
    ORDER BY r.created_at DESC
  `).all(m.id);
}

export function decideReturn(returnId: string, actor: HumanActor, payload: { decision?: string }) {
  return withTransaction((db) => {
    const ret = db.prepare(`
      SELECT r.*, co.merchant_id, co.total_paise, m.organization_id as merchant_org_id
      FROM return_request r
      JOIN customer_order co ON co.id = r.order_id
      JOIN merchant m ON m.id = co.merchant_id
      WHERE r.id = ?
    `).get(returnId) as Record<string, any> | undefined;
    if (!ret || (ret.merchant_org_id !== actor.organizationId && !actor.roles.includes('platform_operator'))) {
      throw new AppError(404, 'RETURN_NOT_FOUND', 'Return request not found');
    }
    const nowStr = new Date().toISOString();
    const nextStatus = payload.decision === 'approve' ? 'completed' : 'rejected';
    db.prepare(`UPDATE return_request SET status = ?, updated_at = ? WHERE id = ?`).run(nextStatus, nowStr, returnId);
    return db.prepare(`SELECT * FROM return_request WHERE id = ?`).get(returnId);
  });
}
