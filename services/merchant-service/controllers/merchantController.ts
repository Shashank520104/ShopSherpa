import { AppError } from '../../../shared/errors.ts';
import { requireHuman } from '../../../shared/authMiddleware.ts';
import { recordAudit } from '../../../shared/audit.ts';
import { toPaise } from '../../../shared/money.ts';
import type { RequestContext } from '../../../shared/types.ts';
import * as merchantModel from '../models/merchantModel.ts';
import * as merchantView from '../views/merchantView.ts';

export async function getMyMerchant(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager', 'platform_operator']);
  const m = merchantModel.getMerchantByOrg(actor.organizationId);
  if (!m) {
    throw new AppError(404, 'MERCHANT_NOT_FOUND', 'No merchant profile for this organization');
  }
  const rules = merchantModel.getDeliveryRules(m.id);
  const tasks = merchantModel.getMerchantTasks(m.id);
  ctx.send(200, {
    merchant: merchantView.formatMerchant(m, rules),
    tasks
  });
}

export async function register(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner']);
  const m = merchantModel.registerMerchant(actor.organizationId, actor.userId, ctx.body || {});
  recordAudit({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: 'merchant.register',
    objectType: 'merchant',
    objectId: m.id,
    after: { status: m.status, trade_name: m.trade_name },
    requestId: ctx.requestId
  });
  ctx.send(201, { merchant: merchantView.formatMerchant(m) });
}

export async function addRule(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const m = merchantModel.getMerchantByOrg(actor.organizationId);
  if (!m) throw new AppError(404, 'MERCHANT_NOT_FOUND', 'Merchant not found');
  const b = ctx.body || {};
  const rule = merchantModel.addDeliveryRule(actor.organizationId, m.id, actor.userId, {
    area_name: b.area_name,
    pin_start: b.pin_start,
    pin_end: b.pin_end,
    packing_days: b.packing_days,
    travel_days: b.travel_days,
    charge_paise: toPaise(b.charge || 0),
    free_above_paise: toPaise(b.free_above || 0)
  });
  ctx.send(201, { rule });
}

export async function changeBank(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner']);
  const m = merchantModel.getMerchantByOrg(actor.organizationId);
  if (!m) throw new AppError(404, 'MERCHANT_NOT_FOUND', 'Merchant not found');
  const { bank_token } = ctx.body || {};
  if (!bank_token) throw new AppError(422, 'VALIDATION_ERROR', 'bank_token is required');
  const res = merchantModel.requestBankChange(actor.organizationId, m.id, actor.userId, String(bank_token));
  recordAudit({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: 'merchant.bank_change_requested',
    objectType: 'merchant',
    objectId: m.id,
    after: { effective_at: res.effective_at },
    requestId: ctx.requestId
  });
  ctx.send(202, res);
}

export async function pauseOrResume(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner', 'platform_operator']);
  const m = actor.roles.includes('platform_operator') && ctx.params.id
    ? merchantModel.getMerchantById(ctx.params.id)
    : merchantModel.getMerchantByOrg(actor.organizationId);
  if (!m) throw new AppError(404, 'NOT_FOUND', 'Merchant not found');
  const { status, note } = ctx.body || {};
  const updated = merchantModel.updateMerchantStatus(m.id, String(status), note, actor.userId);
  recordAudit({
    organizationId: updated.organization_id,
    actorId: actor.userId,
    action: `merchant.status_${status}`,
    objectType: 'merchant',
    objectId: updated.id,
    before: { status: m.status },
    after: { status: updated.status },
    requestId: ctx.requestId
  });
  ctx.send(200, { merchant: merchantView.formatMerchant(updated) });
}

export async function opsListMerchants(ctx: RequestContext): Promise<void> {
  requireHuman(ctx, ['platform_operator']);
  const rows = merchantModel.listMerchantsForOps(ctx.query.status);
  ctx.send(200, { merchants: rows.map((r) => merchantView.formatMerchant(r)) });
}

export async function opsDecision(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['platform_operator']);
  const { decision, note } = ctx.body || {};
  const nextStatus = decision === 'approve' ? 'active' : decision === 'return' ? 'details_complete' : decision === 'pause' ? 'paused' : null;
  if (!nextStatus) throw new AppError(422, 'INVALID_DECISION', 'decision must be approve, return or pause');
  const prev = merchantModel.getMerchantById(ctx.params.id);
  const updated = merchantModel.updateMerchantStatus(ctx.params.id, nextStatus, note, actor.userId);
  recordAudit({
    organizationId: updated.organization_id,
    actorId: actor.userId,
    action: `merchant.${decision}`,
    objectType: 'merchant',
    objectId: updated.id,
    before: { status: prev ? prev.status : null },
    after: { status: updated.status, note },
    requestId: ctx.requestId
  });
  ctx.send(200, { merchant: merchantView.formatMerchant(updated) });
}

export async function qualityReport(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager', 'platform_operator']);
  const m = actor.roles.includes('platform_operator') ? null : merchantModel.getMerchantByOrg(actor.organizationId);
  const report = merchantModel.getQualityReport(m ? m.id : null);
  ctx.send(200, { report });
}

export async function auditHistory(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  const isOp = actor.roles.includes('platform_operator');
  const events = merchantModel.getAuditHistory(actor.organizationId, isOp);
  ctx.send(200, { events });
}
