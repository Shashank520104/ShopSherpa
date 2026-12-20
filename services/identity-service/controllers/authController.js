const { AppError } = require('../../../shared/errors');
const { requireHuman } = require('../../../shared/authMiddleware');
const { recordAudit } = require('../../../shared/audit');
const userModel = require('../models/userModel');
const authView = require('../views/authView');

async function login(ctx) {
  const { email, password } = ctx.body || {};
  if (!email || !password) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Email and password are required', [
      { name: 'email', problem: 'required' },
      { name: 'password', problem: 'required' }
    ]);
  }
  const user = userModel.findUserByEmail(String(email).trim());
  if (!user || user.status !== 'active') {
    throw new AppError(401, 'INVALID_LOGIN', 'Invalid email or password');
  }
  if (user.locked_until && user.locked_until > new Date().toISOString()) {
    throw new AppError(423, 'LOGIN_LOCKED', 'Too many failed attempts. Try again after 15 minutes');
  }
  if (!userModel.verifyPassword(String(password), user.password_hash)) {
    userModel.recordFailedLogin(user);
    throw new AppError(401, 'INVALID_LOGIN', 'Invalid email or password');
  }
  userModel.resetFailedLogin(user.id);
  const { rawToken, expiresAt } = userModel.createSession(user.id, user.organization_id);

  recordAudit({
    organizationId: user.organization_id,
    actorId: user.id,
    action: 'user.login',
    objectType: 'app_user',
    objectId: user.id,
    requestId: ctx.requestId
  });

  const cookie = `ss_session=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=36000`;
  ctx.send(200, authView.formatLoginResponse(user, expiresAt, rawToken), { 'Set-Cookie': cookie });
}

async function logout(ctx) {
  const actor = requireHuman(ctx);
  userModel.revokeSession(actor.sessionId);
  const cookie = `ss_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  ctx.send(200, { logged_out: true }, { 'Set-Cookie': cookie });
}

async function me(ctx) {
  const actor = requireHuman(ctx);
  ctx.send(200, authView.formatMeResponse(actor));
}

async function listAddresses(ctx) {
  const actor = requireHuman(ctx);
  const addresses = userModel.getAddressesForUser(actor.userId, actor.organizationId);
  ctx.send(200, { addresses });
}

async function createAddress(ctx) {
  const actor = requireHuman(ctx);
  const { label, line1, city, pin_code } = ctx.body || {};
  if (!label || !line1 || !city || !/^[1-9][0-9]{5}$/.test(String(pin_code || ''))) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Valid address and 6-digit PIN code are required');
  }
  const addr = userModel.createAddress(actor.userId, actor.organizationId, { label, line1, city, pin_code });
  ctx.send(201, { address: addr });
}

async function demoAccounts(ctx) {
  const accounts = userModel.listDemoAccounts().map((a) => ({
    email: a.email,
    name: a.full_name,
    roles: JSON.parse(a.roles),
    organization: a.organization
  }));
  ctx.send(200, { accounts });
}

module.exports = { login, logout, me, listAddresses, createAddress, demoAccounts };
