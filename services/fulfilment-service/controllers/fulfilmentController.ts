import { requireHuman } from '../../../shared/authMiddleware.ts';
import { AppError } from '../../../shared/errors.ts';
import { toRupees } from '../../../shared/money.ts';
import type { RequestContext } from '../../../shared/types.ts';
import * as fulfilmentModel from '../models/fulfilmentModel.ts';
import * as fulfilmentView from '../views/fulfilmentView.ts';

export async function listOrders(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  const rows = fulfilmentModel.listOrdersForActor(actor);
  ctx.send(200, { orders: rows.map(fulfilmentView.formatOrderSummary) });
}

export async function getOrder(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  const detail = fulfilmentModel.getOrderDetail(ctx.params.no, actor);
  if (!detail) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');
  ctx.send(200, {
    order: fulfilmentView.formatOrderSummary(detail.order),
    lines: detail.lines.map((l) => ({ ...l, unit_price: toRupees(l.unit_price_paise), total: toRupees(l.total_paise) })),
    shipment: detail.shipment,
    events: detail.events,
    returns: detail.returns,
    refunds: detail.refunds.map((r) => ({ ...r, amount: toRupees(r.amount_paise) }))
  });
}

export async function merchantAction(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const updated = fulfilmentModel.merchantAdvanceOrder(ctx.params.no, actor, ctx.body || {});
  ctx.send(200, { order: updated });
}

export async function shipmentEvent(ctx: RequestContext): Promise<void> {
  const b = ctx.body || {};
  const res = fulfilmentModel.recordShipmentEvent(ctx.params.no, {
    state: String(b.state),
    description: b.description,
    location: b.location,
    event_time: b.event_time
  });
  ctx.send(200, res);
}

export async function cancel(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  const res = fulfilmentModel.cancelOrder(ctx.params.no, actor);
  ctx.send(200, res);
}

export async function requestReturn(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  const ret = fulfilmentModel.createReturnRequest(ctx.params.no, actor, ctx.body || {});
  ctx.send(201, { return_request: ret });
}

export async function refund(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner', 'platform_operator']);
  const b = ctx.body || {};
  const res = fulfilmentModel.issueRefund(ctx.params.no, actor, {
    amount: Number(b.amount),
    return_request_id: b.return_request_id
  });
  ctx.send(201, res);
}

export async function calculatePartRefund(ctx: RequestContext): Promise<void> {
  const b = ctx.body || {};
  const paise = fulfilmentModel.computePartRefundPaise(
    Math.round(Number(b.unit_price) * 100),
    Math.round(Number(b.discount) * 100),
    Number(b.total_qty),
    Number(b.returned_qty)
  );
  ctx.send(200, { refund_amount: toRupees(paise), currency: 'INR' });
}

export async function listReturns(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const rows = fulfilmentModel.listMerchantReturns(actor);
  ctx.send(200, { returns: rows });
}

export async function decideReturn(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner', 'platform_operator']);
  const updated = fulfilmentModel.decideReturn(ctx.params.id, actor, ctx.body || {});
  ctx.send(200, { return_request: updated });
}
