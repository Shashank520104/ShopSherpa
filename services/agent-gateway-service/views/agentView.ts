import { toRupees, istTimestamp } from '../../../shared/money.ts';

export function formatProfile(p: Record<string, any>) {
  return {
    id: p.id,
    agent_app_id: p.agent_app_id,
    app_name: p.app_name,
    developer_name: p.developer_name,
    scopes: JSON.parse(p.scopes),
    category_ids: JSON.parse(p.category_ids),
    per_order_limit: toRupees(p.per_order_paise),
    monthly_limit: toRupees(p.monthly_paise),
    used_and_open: p.used_and_open_paise !== undefined ? toRupees(p.used_and_open_paise) : 0,
    currency: 'INR',
    approval_mode: p.approval_mode,
    expires_at: istTimestamp(new Date(p.expires_at)),
    revoked_at: p.revoked_at ? istTimestamp(new Date(p.revoked_at)) : null,
    revoke_reason: p.revoke_reason,
    status: p.revoked_at ? 'stopped' : 'active',
    activity: (p.activity || []).map((a: Record<string, any>) => ({
      id: a.id,
      tool: a.tool,
      purpose: a.purpose,
      decision: a.decision,
      reason: a.reason,
      created_at: istTimestamp(new Date(a.created_at))
    }))
  };
}
