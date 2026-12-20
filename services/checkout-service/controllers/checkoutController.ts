import { getDb } from '../../../shared/db.ts';
import { requireHuman, checkIdempotency, saveIdempotency } from '../../../shared/authMiddleware.ts';
import { AppError } from '../../../shared/errors.ts';
import { recordAudit } from '../../../shared/audit.ts';
import type { RequestContext } from '../../../shared/types.ts';
import * as checkoutModel from '../models/checkoutModel.ts';

export async function approve(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['consumer', 'business_requester', 'purchase_approver']);
  const idemKey = ctx.headers['idempotency-key'];
  const idem = checkIdempotency(actor.organizationId, idemKey, ctx.rawBody);
  if (idem && idem.hit) {
    ctx.send(idem.status!, idem.body);
    return;
  }

  const b = ctx.body || {};
  if (b.approved_total === undefined || !b.address_id || !b.payment_method) {
    throw new AppError(422, 'VALIDATION_ERROR', 'approved_total, address_id and payment_method are required');
  }

  const result = checkoutModel.approveQuote({
    organizationId: actor.organizationId,
    buyerId: actor.userId,
    quoteIdOrNo: ctx.params.id,
    approvedTotal: Number(b.approved_total),
    addressId: String(b.address_id),
    paymentMethod: String(b.payment_method),
    nowIso: b.now
  });

  recordAudit({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: 'quote.approve',
    objectType: 'approval',
    objectId: result.approval_id,
    after: { total: result.payment.amount },
    requestId: ctx.requestId
  });

  if (idem) saveIdempotency(actor.organizationId, idemKey, idem.reqHash, 200, result);
  ctx.send(200, result);
}

export async function decline(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  const res = checkoutModel.declineQuote(actor.userId, ctx.params.id);
  ctx.send(200, res);
}

export async function paymentWebhook(ctx: RequestContext): Promise<void> {
  const sig = ctx.headers['x-signature'];
  const res = checkoutModel.processPaymentWebhook({
    rawBody: ctx.rawBody,
    signature: sig,
    body: ctx.body,
    requestId: ctx.requestId
  });
  ctx.send(200, res);
}

export async function simulatePartnerSuccess(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  const pi = getDb().prepare(`SELECT * FROM payment_intent WHERE id = ? AND organization_id = ?`).get(ctx.params.id, actor.organizationId) as Record<string, any> | undefined;
  if (!pi) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment intent not found');

  const payloadObj = {
    event_id: 'evt_' + String(pi.id).slice(0, 12),
    payment_id: pi.id,
    status: 'succeeded',
    amount: pi.amount_paise / 100,
    timestamp: new Date().toISOString()
  };
  const rawBody = JSON.stringify(payloadObj);
  const sig = checkoutModel.signPaymentPayload(rawBody);
  const res = checkoutModel.processPaymentWebhook({
    rawBody,
    signature: sig,
    body: payloadObj,
    requestId: ctx.requestId
  });
  ctx.send(200, res);
}
