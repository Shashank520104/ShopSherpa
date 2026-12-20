import { istTimestamp } from '../../../shared/money.ts';
import type { HumanActor } from '../../../shared/types.ts';
import type { UserRow } from '../models/userModel.ts';

export function formatLoginResponse(user: UserRow, expiresAt: string, token: string) {
  return {
    user: {
      id: user.id,
      name: user.full_name,
      email: user.email,
      roles: JSON.parse(user.roles) as string[],
      spend_limit_paise: user.spend_limit_paise
    },
    organization: {
      id: user.organization_id,
      name: user.org_name
    },
    expires_at: istTimestamp(new Date(expiresAt)),
    session_token: token
  };
}

export function formatMeResponse(actor: HumanActor) {
  return {
    user: {
      id: actor.userId,
      name: actor.userName,
      email: actor.email,
      roles: actor.roles,
      spend_limit_paise: actor.spendLimitPaise
    },
    organization: {
      id: actor.organizationId,
      name: actor.orgName
    },
    expires_at: istTimestamp(new Date(actor.expiresAt))
  };
}
