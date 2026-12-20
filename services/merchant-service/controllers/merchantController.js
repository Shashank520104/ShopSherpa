const { AppError } = require('../../../shared/errors');
const { requireHuman } = require('../../../shared/authMiddleware');
const { recordAudit } = require('../../../shared/audit');
const { toPaise } = require('../../../shared/money');
const merchantModel = require('../models/merchantModel');
const merchantView = require('../views/merchantView');

async function getMyMerchant(ctx) {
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

async function register(ctx) {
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

async function addRule(ctx) {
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

async function changeBank(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner']);
  const m = merchantModel.getMerchantByOrg(actor.organizationId);
  if (!m) throw new AppError(404, 'MERCHANT_NOT_FOUND', 'Merchant not found');
  const { bank_token } = ctx.body || {};
  if (!bank_token) throw new AppError(422, 'VALIDATION_ERROR', 'bank_token is required');
  const res = merchantModel.requestBankChange(actor.organizationId, m.id, actor.userId, bank_token);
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

async function pauseOrResume(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'platform_operator']);
  const m = actor.roles.includes('platform_operator') && ctx.params.id
    ? merchantModel.getMerchantById(ctx.params.id)
    : merchantModel.getMerchantByOrg(actor.organizationId);
  if (!m) throw new AppError(404, 'NOT_FOUND', 'Merchant not found');
  const { status, note } = ctx.body || {};
  const updated = merchantModel.updateMerchantStatus(m.id, status, note, actor.userId);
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

async function opsListMerchants(ctx) {
  requireHuman(ctx, ['platform_operator']);
  const rows = merchantModel.listMerchantsForOps(ctx.query.status);
  ctx.send(200, { merchants: rows.map((r) => merchantView.formatMerchant(r)) });
}

async function opsDecision(ctx) {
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

async function qualityReport(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager', 'platform_operator']);
  const m = actor.roles.includes('platform_operator') ? null : merchantModel.getMerchantByOrg(actor.organizationId);
  const report = merchantModel.getQualityReport(m ? m.id : null);
  ctx.send(200, { report });
}

async function auditHistory(ctx) {
  const actor = requireHuman(ctx);
  const isOp = actor.roles.includes('platform_operator');
  const events = merchantModel.getAuditHistory(actor.organizationId, isOp);
  ctx.send(200, { events });
}

module.exports = {
  getMyMerchant,
  register,
  addRule,
  changeBank,
  pauseOrResume,
  opsListMerchants,
  opsDecision,
  qualityReport,
  auditHistory
};
