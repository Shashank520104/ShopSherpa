import { AppError } from '../../../shared/errors.ts';
import { requireHuman } from '../../../shared/authMiddleware.ts';
import { recordAudit } from '../../../shared/audit.ts';
import type { RequestContext } from '../../../shared/types.ts';
import * as userModel from '../models/userModel.ts';
import * as authView from '../views/authView.ts';

export async function login(ctx: RequestContext): Promise<void> {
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

export async function logout(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  userModel.revokeSession(actor.sessionId);
  const cookie = `ss_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  ctx.send(200, { logged_out: true }, { 'Set-Cookie': cookie });
}

export async function me(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  ctx.send(200, authView.formatMeResponse(actor));
}

export async function listAddresses(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  const addresses = userModel.getAddressesForUser(actor.userId, actor.organizationId);
  ctx.send(200, { addresses });
}

export async function createAddress(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx);
  const { label, line1, city, pin_code } = ctx.body || {};
  if (!label || !line1 || !city || !/^[1-9][0-9]{5}$/.test(String(pin_code || ''))) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Valid address and 6-digit PIN code are required');
  }
  const addr = userModel.createAddress(actor.userId, actor.organizationId, {
    label: String(label),
    line1: String(line1),
    city: String(city),
    pin_code: String(pin_code)
  });
  ctx.send(201, { address: addr });
}

export async function demoAccounts(ctx: RequestContext): Promise<void> {
  const accounts = userModel.listDemoAccounts().map((a) => ({
    email: a.email,
    name: a.full_name,
    roles: JSON.parse(String(a.roles)),
    organization: a.organization
  }));
  ctx.send(200, { accounts });
}
