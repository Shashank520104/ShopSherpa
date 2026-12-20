import { requireHuman } from '../../../shared/authMiddleware.ts';
import { recordAudit } from '../../../shared/audit.ts';
import { toRupees } from '../../../shared/money.ts';
import type { RequestContext } from '../../../shared/types.ts';
import * as sourcingModel from '../models/sourcingModel.ts';
import * as sourcingView from '../views/sourcingView.ts';

export async function listRfqs(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['business_requester', 'purchase_approver', 'supplier_user']);
  const rfqs = sourcingModel.listRfqsForActor(actor);
  ctx.send(200, { rfqs: rfqs.map(sourcingView.formatRfq) });
}

export async function createRfq(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['business_requester']);
  const rfq = sourcingModel.createRfq(actor.organizationId, actor.userId, ctx.body || {});
  ctx.send(201, { rfq: sourcingView.formatRfq(rfq) });
}

export async function submitQuote(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['supplier_user', 'merchant_owner']);
  const sq = sourcingModel.submitSupplierQuote(ctx.params.id, actor, ctx.body || {});
  ctx.send(201, { supplier_quote_id: sq.id, version_no: sq.version_no, is_late: Boolean(sq.is_late) });
}

export async function getComparison(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['business_requester', 'purchase_approver']);
  const res = await sourcingModel.getComparison(ctx.params.id, actor, ctx.query.now);
  ctx.send(200, res);
}

export async function awardRfq(ctx: RequestContext): Promise<void> {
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

export async function listApprovals(ctx: RequestContext): Promise<void> {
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

export async function decideApproval(ctx: RequestContext): Promise<void> {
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

export async function listPos(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['business_requester', 'purchase_approver']);
  const pos = sourcingModel.listPurchaseOrders(actor.organizationId);
  ctx.send(200, { purchase_orders: pos.map(sourcingView.formatPo) });
}

export async function recordReceipt(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['business_requester', 'purchase_approver']);
  const res = sourcingModel.recordGoodsReceipt(ctx.params.id, actor, ctx.body || {});
  ctx.send(201, res);
}

export async function matchInvoice(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['business_requester', 'purchase_approver']);
  const res = sourcingModel.matchSupplierInvoice(ctx.params.id, actor, ctx.body || {});
  ctx.send(201, res);
}

export async function sourcingReport(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['purchase_approver', 'business_requester']);
  ctx.send(200, sourcingModel.getSourcingReport(actor.organizationId));
}

export async function internalDraft(ctx: RequestContext): Promise<void> {
  const b = ctx.body || {};
  ctx.send(201, {
    draft_id: 'DRAFT-' + Date.now(),
    title: b.title || 'Draft RFQ',
    quantity: b.quantity || 100,
    status: 'draft'
  });
}
