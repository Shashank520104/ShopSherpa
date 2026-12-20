import { esc } from '../models/store.js';
export function renderOpsView(state) {
    const isOp = (state.user?.roles || []).includes('platform_operator');
    if (!isOp) {
        return `<div class="card muted">Sign in as a Platform Operator (<code>rohini@shopsherpa.in</code>) to access Trust &amp; Safety Operations.</div>`;
    }
    const tab = state.opsTab || 'merchants';
    let content = '';
    if (tab === 'merchants') {
        const list = state.opsMerchants || [];
        content = `
      <h2 style="margin-top:0">Merchant Onboarding &amp; Status</h2>
      <div class="card">
        <table>
          <thead><tr><th>Merchant</th><th>GSTIN</th><th>Status</th><th>Reliability</th><th>Action</th></tr></thead>
          <tbody>
            ${list.map((m) => `
              <tr>
                <td><strong>${esc(m.trade_name)}</strong><div class="muted">${esc(m.review_note || '')}</div></td>
                <td class="mono">${esc(m.gstin || '—')}</td>
                <td><span class="badge ${m.status === 'active' ? 'badge-green' : 'badge-amber'}">${esc(m.status)}</span></td>
                <td>${m.reliability?.score ?? 'New'}</td>
                <td>
                  ${m.status !== 'active' ? `<button class="btn btn-sm btn-primary ops-merchant-btn" data-id="${esc(m.id)}" data-decision="approve">Approve</button>` : ''}
                  ${m.status === 'active' ? `<button class="btn btn-sm btn-danger ops-merchant-btn" data-id="${esc(m.id)}" data-decision="pause">Pause</button>` : ''}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    }
    else if (tab === 'joins') {
        const joins = state.opsJoins || [];
        content = `
      <h2 style="margin-top:0">Product Join Queue (70–89 points)</h2>
      ${joins.length === 0 ? `<div class="card muted">Queue is empty.</div>` : joins.map((j) => `
        <div class="card row-between">
          <div>
            <strong>${esc(j.incoming_title)}</strong> vs <strong>${esc(j.candidate_title || 'Candidate')}</strong>
            <div class="muted">Match score: ${j.points} points</div>
          </div>
          <div class="row-gap">
            <button class="btn btn-sm btn-primary ops-join-btn" data-id="${esc(j.id)}" data-decision="approve">Join</button>
            <button class="btn btn-sm ops-join-btn" data-id="${esc(j.id)}" data-decision="separate">Keep separate</button>
          </div>
        </div>
      `).join('')}
    `;
    }
    else if (tab === 'agents') {
        const agents = state.opsAgents || [];
        content = `
      <h2 style="margin-top:0">Agents in the last 24 hours</h2>
      <div class="card">
        <table>
          <thead><tr><th>Agent</th><th>Buyers</th><th>Calls</th><th>Refused</th><th>State</th><th>Action</th></tr></thead>
          <tbody>
            ${agents.map((a) => `
              <tr>
                <td><strong>${esc(a.name)}</strong></td>
                <td>${a.buyers}</td>
                <td>${a.calls_24h}</td>
                <td>${a.refused_pct}%</td>
                <td><span class="badge ${a.status === 'active' ? 'badge-green' : 'badge-red'}">${esc(a.status)}</span></td>
                <td>
                  ${a.status !== 'stopped' ? `<button class="btn btn-sm btn-danger ops-stop-agent-btn" data-id="${esc(a.id)}">Stop agent</button>` : esc(a.stop_note || 'Stopped')}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    }
    else if (tab === 'audit') {
        const events = state.opsAudit || [];
        content = `
      <h2 style="margin-top:0">Immutable Audit History</h2>
      <div class="card">
        <table>
          <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Object</th><th>Request ID</th></tr></thead>
          <tbody>
            ${events.map((e) => `
              <tr>
                <td class="mono">${esc(String(e.occurred_at).slice(0, 19).replace('T', ' '))}</td>
                <td class="mono">${esc(String(e.actor_id).slice(0, 12))}</td>
                <td><strong>${esc(e.action)}</strong></td>
                <td>${esc(e.object_type)}</td>
                <td class="mono">${esc(e.request_id)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    }
    return `
    <div class="portal-shell">
      <aside class="sidebar">
        <button class="o-tab-btn ${tab === 'merchants' ? 'active' : ''}" data-otab="merchants">Merchants</button>
        <button class="o-tab-btn ${tab === 'joins' ? 'active' : ''}" data-otab="joins">Product joins</button>
        <button class="o-tab-btn ${tab === 'agents' ? 'active' : ''}" data-otab="agents">Agents</button>
        <button class="o-tab-btn ${tab === 'audit' ? 'active' : ''}" data-otab="audit">History</button>
      </aside>
      <section>${content}</section>
    </div>
  `;
}
