import { esc, formatINR, type AppState } from '../models/store.js';

export function renderAgentsView(state: AppState): string {
  const profiles = state.profiles || [];
  const apps = state.apps || [];

  return `
    <div class="row-between" style="margin-bottom:1rem">
      <div>
        <h2 style="margin:0">Agents that may act for you</h2>
        <div class="muted">An agent never sees your password, card or UPI PIN.</div>
      </div>
      <button class="btn btn-primary" id="btn-toggle-connect">Connect an agent</button>
    </div>

    <div id="connect-agent-panel" class="card" style="display:none">
      <h3 style="margin-top:0">Connect an AI assistant</h3>
      <p class="muted">DPDP Notice v1.0-2026: You grant limited search, quote and order-request permissions. Every purchase requires your explicit approval.</p>
      <form id="connect-agent-form" class="grid-2">
        <div class="field-group">
          <label>Agent application</label>
          <select name="agent_app_id">
            ${apps.map((a) => `<option value="${esc(a.id)}">${esc(a.name)} by ${esc(a.developer_name)}</option>`).join('')}
          </select>
        </div>
        <div class="field-group">
          <label>Per-order limit (₹)</label>
          <input type="number" name="per_order_limit" value="4000" min="1" max="200000">
        </div>
        <div class="field-group">
          <label>Monthly limit (₹)</label>
          <input type="number" name="monthly_limit" value="10000" min="1">
        </div>
        <div class="field-group">
          <label>Valid until</label>
          <input type="date" name="expires_at" value="2027-02-28">
        </div>
        <div style="grid-column:1 / -1">
          <button type="submit" class="btn btn-primary">Confirm consent &amp; generate token</button>
        </div>
      </form>
    </div>

    ${profiles.length === 0 ? `<div class="card muted">No agent is connected. You can shop without one.</div>` : ''}

    ${profiles.map((p) => {
      const pct = Math.min(100, Math.round((p.used_and_open / p.monthly_limit) * 100));
      return `
        <div class="card">
          <div class="row-between">
            <div>
              <strong>${esc(p.app_name)}</strong>, by ${esc(p.developer_name)}
              <span class="badge ${p.status === 'active' ? 'badge-green' : 'badge-red'}" style="margin-left:0.4rem">${esc(p.status)}</span>
            </div>
            ${p.status === 'active' ? `<button class="btn btn-danger btn-sm stop-profile-btn" data-profile="${esc(p.id)}">Stop</button>` : ''}
          </div>
          <div class="grid-2" style="margin-top:0.85rem">
            <div>
              <div class="muted">May do</div>
              <div>${esc((p.scopes as string[]).join(', '))}</div>
              <div class="muted" style="margin-top:0.5rem">One order limit</div>
              <div>up to ${formatINR(p.per_order_limit)}</div>
              <div class="muted" style="margin-top:0.5rem">This month</div>
              <div class="progress-track" style="margin:0.3rem 0">
                <div class="progress-fill" style="width:${pct}%"></div>
              </div>
              <div class="muted">${formatINR(p.used_and_open)} of ${formatINR(p.monthly_limit)}</div>
            </div>
            <div>
              <div class="muted">May not do</div>
              <div>Pay, change address, start refunds</div>
              <div class="muted" style="margin-top:0.5rem">Last activity</div>
              ${((p.activity || []) as any[]).slice(0, 4).map((a) => `
                <div class="row-between" style="font-size:0.82rem; padding:0.2rem 0; border-bottom:1px solid var(--border-subtle)">
                  <span>${esc(a.tool)}</span>
                  <span class="badge ${a.decision === 'allowed' ? 'badge-green' : 'badge-red'}">${esc(a.reason || a.decision)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }).join('')}
  `;
}
