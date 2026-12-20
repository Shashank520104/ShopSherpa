const { requireHuman } = require('../../../shared/authMiddleware');
const { recordAudit } = require('../../../shared/audit');
const { toRupees } = require('../../../shared/money');
const sourcingModel = require('../models/sourcingModel');
const sourcingView = require('../views/sourcingView');

async function listRfqs(ctx) {
  const actor = requireHuman(ctx, ['business_requester', 'purchase_approver', 'supplier_user']);
  const rfqs = sourcingModel.listRfqsForActor(actor);
  ctx.send(200, { rfqs: rfqs.map(sourcingView.formatRfq) });
}

async function createRfq(ctx) {
  const actor = requireHuman(ctx, ['business_requester']);
  const rfq = sourcingModel.createRfq(actor.organizationId, actor.userId, ctx.body || {});
  ctx.send(201, { rfq: sourcingView.formatRfq(rfq) });
}

async function submitQuote(ctx) {
  const actor = requireHuman(ctx, ['supplier_user', 'merchant_owner']);
  const sq = sourcingModel.submitSupplierQuote(ctx.params.id, actor, ctx.body || {});
  ctx.send(201, { supplier_quote_id: sq.id, version_no: sq.version_no, is_late: Boolean(sq.is_late) });
}

async function getComparison(ctx) {
  const actor = requireHuman(ctx, ['business_requester', 'purchase_approver']);
  const res = await sourcingModel.getComparison(ctx.params.id, actor, ctx.query.now);
  ctx.send(200, res);
}

async function awardRfq(ctx) {
  const actor = requireHuman(ctx, ['business_requester']);
  const res = await sourcingModel.recommendAward(ctx.params.id, actor, ctx.body || {}, ctx.body?.now);
  recordAudit({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: 'rfq.recommend',
    objectType: 'rfq',
    objectId: ctx.params.id,
    after: { status: res.status },
    requestId: ctx.requestId
  });
  ctx.send(res.status === 'pending_approval' ? 202 : 201, res);
}

async function listApprovals(ctx) {
  const actor = requireHuman(ctx, ['purchase_approver', 'business_requester']);
  const rows = sourcingModel.listPendingApprovals(actor.organizationId);
  ctx.send(200, {
    approvals: rows.map((a) => ({
      ...a,
      landed_cost: toRupees(a.landed_cost_paise),
      gst: toRupees(a.gst_paise),
      total_with_gst: toRupees(a.total_with_gst_paise),
      currency: 'INR'
    }))
  });
}

async function decideApproval(ctx) {
  const actor = requireHuman(ctx, ['purchase_approver', 'business_requester']);
  const res = sourcingModel.decideApproval(ctx.params.id, actor, ctx.body || {});
  recordAudit({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: `approval.${ctx.body?.decision}`,
    objectType: 'rfq_award',
    objectId: ctx.params.id,
    after: { status: res.status },
    requestId: ctx.requestId
  });
  ctx.send(200, res);
}

async function listPos(ctx) {
  const actor = requireHuman(ctx, ['business_requester', 'purchase_approver']);
  const pos = sourcingModel.listPurchaseOrders(actor.organizationId);
  ctx.send(200, { purchase_orders: pos.map(sourcingView.formatPo) });
}

async function recordReceipt(ctx) {
  const actor = requireHuman(ctx, ['business_requester', 'purchase_approver']);
  const res = sourcingModel.recordGoodsReceipt(ctx.params.id, actor, ctx.body || {});
  ctx.send(201, res);
}

async function matchInvoice(ctx) {
  const actor = requireHuman(ctx, ['business_requester', 'purchase_approver']);
  const res = sourcingModel.matchSupplierInvoice(ctx.params.id, actor, ctx.body || {});
  ctx.send(201, res);
}

async function sourcingReport(ctx) {
  const actor = requireHuman(ctx, ['purchase_approver', 'business_requester']);
  ctx.send(200, sourcingModel.getSourcingReport(actor.organizationId));
}

async function internalDraft(ctx) {
  const b = ctx.body || {};
  ctx.send(201, {
    draft_id: 'DRAFT-' + Date.now(),
    title: b.title || 'Draft RFQ',
    quantity: b.quantity || 100,
    status: 'draft'
  });
}

module.exports = {
  listRfqs,
  createRfq,
  submitQuote,
  getComparison,
  awardRfq,
  listApprovals,
  decideApproval,
  listPos,
  recordReceipt,
  matchInvoice,
  sourcingReport,
  internalDraft
};
