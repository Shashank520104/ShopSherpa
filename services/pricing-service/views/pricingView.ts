import { toRupees, istTimestamp } from '../../../shared/money.ts';

export function formatQuote(q: Record<string, any>) {
  const lines = (JSON.parse(q.lines_json || '[]') as Array<{ name: string; amount_paise: number }>).map((l) => ({
    name: l.name,
    amount: toRupees(l.amount_paise)
  }));
  return {
    id: q.id,
    quote_id: q.quote_no,
    currency: 'INR',
    lines,
    total: toRupees(q.total_paise),
    total_paise: q.total_paise,
    arrives: q.arrives_date,
    deliver_to: q.deliver_to,
    quantity: q.quantity,
    stock_confirmed: Boolean(q.stock_confirmed),
    freshness_note: q.freshness_note,
    content_hash: q.content_hash,
    expires_at: istTimestamp(new Date(q.expires_at)),
    status: q.status,
    replaces_quote_id: q.replaces_quote_id,
    next_step: 'request_approval'
  };
}
