const { requireHuman, checkIdempotency, saveIdempotency } = require('../../../shared/authMiddleware');
const { AppError } = require('../../../shared/errors');
const { recordAudit } = require('../../../shared/audit');
const checkoutModel = require('../models/checkoutModel');

async function approve(ctx) {
  const actor = requireHuman(ctx, ['consumer', 'business_requester', 'purchase_approver']);
  const idemKey = ctx.headers['idempotency-key'];
  const idem = checkIdempotency(actor.organizationId, idemKey, ctx.rawBody);
  if (idem && idem.hit) {
    ctx.send(idem.status, idem.body);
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
    approvedTotal: b.approved_total,
    addressId: b.address_id,
    paymentMethod: b.payment_method,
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

async function decline(ctx) {
  const actor = requireHuman(ctx);
  const res = checkoutModel.declineQuote(actor.userId, ctx.params.id);
  ctx.send(200, res);
}

async function paymentWebhook(ctx) {
  const sig = ctx.headers['x-signature'];
  const res = checkoutModel.processPaymentWebhook({
    rawBody: ctx.rawBody,
    signature: sig,
    body: ctx.body,
    requestId: ctx.requestId
  });
  ctx.send(200, res);
}

async function simulatePartnerSuccess(ctx) {
  const actor = requireHuman(ctx);
  const { getDb } = require('../../../shared/db');
  const pi = getDb().prepare(`SELECT * FROM payment_intent WHERE id = ? AND organization_id = ?`).get(ctx.params.id, actor.organizationId);
  if (!pi) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment intent not found');

  const payloadObj = {
    event_id: 'evt_' + pi.id.slice(0, 12),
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

module.exports = { approve, decline, paymentWebhook, simulatePartnerSuccess };
