const { requireHuman } = require('../../../shared/authMiddleware');
const { AppError } = require('../../../shared/errors');
const { toRupees } = require('../../../shared/money');
const fulfilmentModel = require('../models/fulfilmentModel');
const fulfilmentView = require('../views/fulfilmentView');

async function listOrders(ctx) {
  const actor = requireHuman(ctx);
  const rows = fulfilmentModel.listOrdersForActor(actor);
  ctx.send(200, { orders: rows.map(fulfilmentView.formatOrderSummary) });
}

async function getOrder(ctx) {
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

async function merchantAction(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const updated = fulfilmentModel.merchantAdvanceOrder(ctx.params.no, actor, ctx.body || {});
  ctx.send(200, { order: updated });
}

async function shipmentEvent(ctx) {
  const res = fulfilmentModel.recordShipmentEvent(ctx.params.no, ctx.body || {});
  ctx.send(200, res);
}

async function cancel(ctx) {
  const actor = requireHuman(ctx);
  const res = fulfilmentModel.cancelOrder(ctx.params.no, actor);
  ctx.send(200, res);
}

async function requestReturn(ctx) {
  const actor = requireHuman(ctx);
  const ret = fulfilmentModel.createReturnRequest(ctx.params.no, actor, ctx.body || {});
  ctx.send(201, { return_request: ret });
}

async function refund(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'platform_operator']);
  const res = fulfilmentModel.issueRefund(ctx.params.no, actor, ctx.body || {});
  ctx.send(201, res);
}

async function calculatePartRefund(ctx) {
  const b = ctx.body || {};
  const paise = fulfilmentModel.computePartRefundPaise(
    Math.round(Number(b.unit_price) * 100),
    Math.round(Number(b.discount) * 100),
    Number(b.total_qty),
    Number(b.returned_qty)
  );
  ctx.send(200, { refund_amount: toRupees(paise), currency: 'INR' });
}

async function listReturns(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const rows = fulfilmentModel.listMerchantReturns(actor);
  ctx.send(200, { returns: rows });
}

async function decideReturn(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'platform_operator']);
  const updated = fulfilmentModel.decideReturn(ctx.params.id, actor, ctx.body || {});
  ctx.send(200, { return_request: updated });
}

module.exports = {
  listOrders,
  getOrder,
  merchantAction,
  shipmentEvent,
  cancel,
  requestReturn,
  refund,
  calculatePartRefund,
  listReturns,
  decideReturn
};
