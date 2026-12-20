import { AppError } from '../../../shared/errors.ts';
import { requireAuth, checkIdempotency, saveIdempotency } from '../../../shared/authMiddleware.ts';
import type { RequestContext } from '../../../shared/types.ts';
import * as pricingModel from '../models/pricingModel.ts';
import * as pricingView from '../views/pricingView.ts';

export async function createQuote(ctx: RequestContext): Promise<void> {
  const actor = requireAuth(ctx);
  if (actor.type === 'agent' && !actor.scopes.includes('quote.create')) {
    throw new AppError(403, 'SCOPE_MISSING', 'Agent profile lacks quote.create scope');
  }
  const idemKey = ctx.headers['idempotency-key'];
  const idem = checkIdempotency(actor.organizationId, idemKey, ctx.rawBody);
  if (idem && idem.hit) {
    ctx.send(idem.status!, idem.body);
    return;
  }

  const b = ctx.body || {};
  if (!b.offer_id || !b.quantity || !/^[1-9][0-9]{5}$/.test(String(b.deliver_to || ''))) {
    throw new AppError(422, 'VALIDATION_ERROR', 'offer_id, quantity and valid 6-digit deliver_to are required');
  }

  const q = pricingModel.createQuote({
    organizationId: actor.organizationId,
    buyerId: actor.userId,
    agentProfileId: actor.type === 'agent' ? actor.agentProfileId : null,
    offerId: String(b.offer_id),
    quantity: Number(b.quantity),
    deliverTo: String(b.deliver_to),
    buyerType: b.buyer_type || 'consumer',
    nowIso: b.now
  });

  const payload = pricingView.formatQuote(q);
  if (idem) saveIdempotency(actor.organizationId, idemKey, idem.reqHash, 201, payload);
  ctx.send(201, payload);
}

export async function getQuote(ctx: RequestContext): Promise<void> {
  const actor = requireAuth(ctx);
  const detail = pricingModel.getQuoteDetail(ctx.params.id, ctx.query.now);
  if (!detail) throw new AppError(404, 'QUOTE_NOT_FOUND', 'Quote not found');
  if (detail.quote.buyer_id !== actor.userId) {
    throw new AppError(404, 'QUOTE_NOT_FOUND', 'Quote not found');
  }
  const formatted = pricingView.formatQuote(detail.quote);
  ctx.send(200, {
    ...formatted,
    product_title: detail.quote.product_title,
    variant_label: detail.quote.variant_label,
    seller_name: detail.quote.seller_name,
    return_rule: detail.quote.merchant_return_rule,
    agent_name: detail.quote.agent_name,
    price_changed: detail.price_changed,
    expired: detail.expired,
    current_total: detail.current_total_paise / 100
  });
}

export async function refreshQuote(ctx: RequestContext): Promise<void> {
  const actor = requireAuth(ctx);
  const detail = pricingModel.getQuoteDetail(ctx.params.id);
  if (!detail || detail.quote.buyer_id !== actor.userId) {
    throw new AppError(404, 'QUOTE_NOT_FOUND', 'Quote not found');
  }
  const { oldQuote, newQuote } = pricingModel.refreshQuote(detail.quote.id, ctx.body?.now);
  ctx.send(201, {
    old_total: oldQuote.total_paise / 100,
    quote: pricingView.formatQuote(newQuote)
  });
}

export async function internalCalculateBusiness(ctx: RequestContext): Promise<void> {
  const b = ctx.body || {};
  const res = pricingModel.calculateBusinessCost({
    quantity: Number(b.quantity),
    unitPricePaise: Number(b.unit_price_paise),
    freightPaise: Number(b.freight_paise || 0),
    gstRate: b.gst_rate !== undefined ? Number(b.gst_rate) : 0.18
  });
  ctx.send(200, res);
}
