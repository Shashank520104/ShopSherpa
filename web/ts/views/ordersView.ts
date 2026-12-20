import { esc, formatINR, type AppState } from '../models/store.js';

export function renderOrdersView(state: AppState): string {
  const orders = state.orders || [];
  return `
    <h2 style="margin-top:0">Your orders</h2>
    ${orders.length === 0 ? `<div class="card muted">No orders yet.</div>` : ''}
    ${orders.map((o) => `
      <div class="card">
        <div class="row-between">
          <div>
            <strong class="mono">${esc(o.order_no)}</strong> — ${esc(o.title)}
            ${o.prepared_by_agent ? `<span class="badge badge-blue" style="margin-left:0.4rem">Prepared by agent</span>` : ''}
          </div>
          <span class="badge badge-green">${esc(String(o.status).replace(/_/g, ' '))}</span>
        </div>
        <div class="row-between" style="margin-top:0.5rem">
          <div class="muted">Seller: ${esc(o.merchant_name)} · Promised: ${esc(o.promised_date)} · Tracking: <span class="mono">${esc(o.tracking_no || 'pending')}</span></div>
          <strong>${formatINR(o.total)}</strong>
        </div>
        <div class="row-gap" style="margin-top:0.75rem">
          ${['ordered', 'accepted', 'packed'].includes(o.status) ? `<button class="btn btn-sm cancel-order-btn" data-order="${esc(o.order_no)}">Cancel order</button>` : ''}
          ${o.status === 'delivered' ? `<button class="btn btn-sm request-return-btn" data-order="${esc(o.order_no)}">I need help / Return</button>` : ''}
        </div>
      </div>
    `).join('')}
  `;
}
