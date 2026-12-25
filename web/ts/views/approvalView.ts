import { esc, formatINR, type AppState } from '../models/store.js';

export function renderApprovalView(state: AppState): string {
  const q = state.activeQuote;
  if (!q) {
    return `<div class="card muted">Confirming price and stock with the seller...</div>`;
  }

  return `
    <div class="card">
      ${q.agent_name ? `<div class="muted">Prepared by your agent ${esc(q.agent_name)}</div>` : `<div class="muted">Quote ${esc(q.quote_id)}</div>`}
      <h2 style="margin:0.35rem 0 1rem">Do you want to buy this?</h2>

      ${q.price_changed ? `
        <div class="notice-amber">
          <strong>The price changed.</strong> It was ${formatINR(q.total)}. Now it is ${formatINR(q.current_total)}.
          <div style="margin-top:0.5rem">
            <button class="btn btn-sm btn-primary" id="btn-refresh-quote" data-quote="${esc(q.quote_id)}">Check new price</button>
          </div>
        </div>
      ` : ''}

      ${q.expired ? `
        <div class="notice-amber">
          <strong>This quote has expired.</strong> Refresh to confirm the latest price and stock.
          <div style="margin-top:0.5rem">
            <button class="btn btn-sm btn-primary" id="btn-refresh-quote" data-quote="${esc(q.quote_id)}">Get fresh quote</button>
          </div>
        </div>
      ` : ''}

      <div class="card" style="background:var(--bg-canvas)">
        <strong>${esc(q.product_title)}</strong>
        <div class="muted">${esc(q.variant_label)} · ${q.quantity} piece(s)</div>
        <div class="muted">Seller: ${esc(q.seller_name)}</div>
      </div>

      <table style="margin-bottom:1rem">
        <tbody>
          ${((q.lines || []) as any[]).map((l) => `
            <tr>
              <td>${l.name === 'item' ? 'Price, tax included' : 'Delivery'}</td>
              <td style="text-align:right">${formatINR(l.amount)}</td>
            </tr>
          `).join('')}
          <tr>
            <td><strong>Total</strong></td>
            <td style="text-align:right"><strong>${formatINR(q.total)}</strong></td>
          </tr>
        </tbody>
      </table>

      <div style="margin-bottom:1rem; font-size:0.9rem">
        <div>Arrives <strong>${esc(q.arrives)}</strong> at PIN ${esc(q.deliver_to)}</div>
        <div class="muted">${esc(q.return_rule || '7 days, unused')}. Damaged on arrival: seller pays.</div>
        <div class="muted">Price held until ${esc(new Date(q.expires_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }))}</div>
      </div>

      <div class="field-group">
        <label>Delivery address</label>
        <select id="approve-address">
          ${state.addresses.map((a) => `<option value="${esc(a.id)}">${esc(a.label)} — ${esc(a.line1)}, ${esc(a.pin_code)}</option>`).join('')}
        </select>
      </div>

      <div class="field-group">
        <label>Payment method</label>
        <select id="approve-method">
          <option value="upi">UPI (Instant)</option>
          <option value="card">Card</option>
        </select>
      </div>

      <div class="row-between" style="margin-top:1.25rem">
        <button class="btn" id="btn-decline-quote" data-quote="${esc(q.quote_id)}">Not now</button>
        <button class="btn btn-primary" id="btn-approve-pay" data-quote="${esc(q.quote_id)}" data-total="${q.total}" ${q.price_changed || q.expired ? 'disabled' : ''}>
          Approve and pay ${formatINR(q.total)}
        </button>
      </div>
    </div>
  `;
}
