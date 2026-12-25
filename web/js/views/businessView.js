import { esc, formatINR } from '../models/store.js';
export function renderBusinessView(state) {
    const roles = state.user?.roles || [];
    const isSupplier = roles.includes('supplier_user');
    const isB2b = roles.includes('business_requester') || roles.includes('purchase_approver');
    if (!state.user || (!isB2b && !isSupplier)) {
        return `<div class="card muted">Sign in as a business requester (<code>imtiaz@trimurti.in</code>), purchase approver (<code>shalini@trimurti.in</code>), or supplier to access B2B Sourcing.</div>`;
    }
    if (isSupplier) {
        const rfqs = state.rfqs || [];
        return `
      <h2 style="margin-top:0">Supplier Inbox — Invited RFQs</h2>
      ${rfqs.map((r) => `
        <div class="card">
          <div class="row-between">
            <div><strong class="mono">${esc(r.rfq_no)}</strong> — ${esc(r.title)} (${r.quantity} ${esc(r.unit)})</div>
            <span class="badge badge-blue">Answer by ${esc(String(r.answer_by).slice(0, 16))}</span>
          </div>
          <form class="supplier-quote-form grid-3" data-rfq="${esc(r.rfq_no)}" style="margin-top:0.85rem">
            <div class="field-group"><label>Unit price (₹, excl GST)</label><input type="number" name="unit_price" required></div>
            <div class="field-group"><label>Freight (₹)</label><input type="number" name="freight" required value="0"></div>
            <div class="field-group"><label>Delivery days</label><input type="number" name="delivery_days" required value="7"></div>
            <div style="grid-column:1 / -1"><button type="submit" class="btn btn-primary btn-sm">Submit sealed quotation</button></div>
          </form>
        </div>
      `).join('')}
    `;
    }
    const tab = state.businessTab || 'requests';
    let content = '';
    if (tab === 'requests') {
        const rfqs = state.rfqs || [];
        content = `
      <h2 style="margin-top:0">Business Requests (RFQs)</h2>
      ${rfqs.map((r) => `
        <div class="card row-between">
          <div>
            <strong class="mono">${esc(r.rfq_no)}</strong> — ${esc(r.title)}
            <div class="muted">${r.quantity} ${esc(r.unit)} · Required by ${esc(String(r.required_by).slice(0, 10))} · Status: ${esc(r.status)}</div>
          </div>
          <button class="btn btn-primary btn-sm open-compare-btn" data-rfq="${esc(r.rfq_no)}">Compare quotations</button>
        </div>
      `).join('')}
    `;
    }
    else if (tab === 'compare') {
        const comp = state.selectedRfqComparison;
        if (!comp) {
            content = `<div class="card muted">Select an RFQ from Requests to compare quotations.</div>`;
        }
        else {
            const quotes = comp.quotes || [];
            const minLanded = quotes.length ? Math.min(...quotes.map((q) => q.landed_cost)) : 0;
            const minDays = quotes.length ? Math.min(...quotes.map((q) => q.days)) : 0;
            const maxScore = quotes.length ? Math.max(...quotes.map((q) => q.points)) : 0;
            content = `
        <div class="row-between" style="margin-bottom:0.75rem">
          <h2 style="margin:0">${esc(comp.title)} (${comp.quantity} units)</h2>
          <span class="badge badge-blue">Required within ${comp.required_days} days</span>
        </div>
        <div class="card" style="overflow-x:auto">
          <table>
            <thead>
              <tr>
                <th>Fact</th>
                ${quotes.map((q) => `<th>${esc(q.supplier)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              <tr><td>Unit price, no GST</td>${quotes.map((q) => `<td>${formatINR(q.unit_price)}</td>`).join('')}</tr>
              <tr><td>Freight</td>${quotes.map((q) => `<td>${formatINR(q.freight)}</td>`).join('')}</tr>
              <tr>
                <td><strong>Landed cost, no GST</strong></td>
                ${quotes.map((q) => `<td><strong>${formatINR(q.landed_cost)}</strong> ${q.landed_cost === minLanded ? `<span class="badge badge-green">lowest</span>` : ''}</td>`).join('')}
              </tr>
              <tr>
                <td>Delivery</td>
                ${quotes.map((q) => `<td>${q.days} days ${q.days === minDays ? `<span class="badge badge-green">fastest</span>` : ''} ${!q.meets_date ? `<span class="badge badge-red">${esc(q.date_note)}</span>` : ''}</td>`).join('')}
              </tr>
              <tr><td>On time so far</td>${quotes.map((q) => `<td>${Math.round(q.on_time_share * 100)}%</td>`).join('')}</tr>
              <tr><td>Warranty</td>${quotes.map((q) => `<td>${esc(q.warranty)}</td>`).join('')}</tr>
              <tr>
                <td><strong>Points (${comp.weights.price}, ${comp.weights.speed}, ${comp.weights.reliability})</strong></td>
                ${quotes.map((q) => `<td><strong>${q.points}</strong> ${q.points === maxScore ? `<span class="badge badge-blue">highest</span>` : ''}</td>`).join('')}
              </tr>
            </tbody>
          </table>
        </div>
        ${roles.includes('business_requester') ? `
          <div class="card">
            <h3 style="margin-top:0">Recommend a supplier</h3>
            <form id="recommend-award-form" data-rfq="${esc(comp.rfq)}">
              <div class="grid-2">
                <div class="field-group">
                  <label>Recommended supplier</label>
                  <select name="merchant_id">
                    ${quotes.map((q) => `<option value="${esc(q.merchant_id)}">${esc(q.supplier)} (${formatINR(q.total_with_gst)} incl. 18% GST)</option>`).join('')}
                  </select>
                </div>
                <div class="field-group">
                  <label>Reason (at least 10 characters)</label>
                  <input type="text" name="reason" required minlength="10" value="9 days is enough. Saves ₹5,500 compared with Prakash.">
                </div>
              </div>
              <button type="submit" class="btn btn-primary">Recommend and send for approval</button>
            </form>
          </div>
        ` : ''}
      `;
        }
    }
    else if (tab === 'approvals') {
        const apps = state.approvals || [];
        content = `
      <h2 style="margin-top:0">Company Purchase Approvals</h2>
      ${apps.length === 0 ? `<div class="card muted">No purchase is waiting.</div>` : apps.map((a) => `
        <div class="card">
          <div class="row-between">
            <h3 style="margin:0">Approve ${formatINR(a.total_with_gst)} to ${esc(a.supplier_name)}?</h3>
            <span class="badge ${a.approval_status === 'approved' ? 'badge-green' : a.approval_status === 'rejected' ? 'badge-red' : 'badge-amber'}">${esc(a.approval_status)}</span>
          </div>
          <div class="grid-2" style="margin-top:0.75rem">
            <div>
              <div class="muted">Asked by: <strong>${esc(a.requester_name)}</strong> · Item: ${esc(a.rfq_title)}</div>
              <div>Without GST: ${formatINR(a.landed_cost)} · GST: ${formatINR(a.gst)}</div>
              <div style="margin-top:0.4rem"><strong>Reason:</strong> ${esc(a.reason)}</div>
            </div>
            <div>
              <span class="badge badge-green">Sealed deadline respected</span>
              <span class="badge badge-green">No split order (14d)</span>
            </div>
          </div>
          ${a.approval_status === 'pending' && roles.includes('purchase_approver') ? `
            <div class="row-gap" style="margin-top:0.85rem">
              <input type="text" id="app-comment-${esc(a.id)}" placeholder="Optional note (required to reject)" style="flex:1; padding:0.45rem 0.65rem; border:1px solid var(--border-strong); border-radius:6px">
              <button class="btn btn-danger btn-sm decide-approval-btn" data-id="${esc(a.id)}" data-decision="reject">Reject</button>
              <button class="btn btn-primary btn-sm decide-approval-btn" data-id="${esc(a.id)}" data-decision="approve">Approve</button>
            </div>
          ` : ''}
        </div>
      `).join('')}
    `;
    }
    else if (tab === 'pos') {
        const pos = state.purchaseOrders || [];
        content = `
      <h2 style="margin-top:0">Purchase Orders &amp; Three-Way Match</h2>
      ${pos.length === 0 ? `<div class="card muted">No purchase orders yet.</div>` : pos.map((po) => `
        <div class="card">
          <div class="row-between">
            <div><strong class="mono">${esc(po.po_no)}</strong> — ${esc(po.title)} (${esc(po.supplier_name)})</div>
            <span class="badge badge-green">${esc(po.status)}</span>
          </div>
          <div class="muted" style="margin:0.35rem 0">Ordered: ${po.ordered_qty} @ ${formatINR(po.unit_price)} + Freight ${formatINR(po.freight)} + GST ${formatINR(po.gst)} = <strong>${formatINR(po.total)}</strong></div>
          ${po.receipts.length ? `<div class="muted">Receipts: ${po.receipts.map((r) => `${r.accepted_qty} accepted, ${r.rejected_qty} rejected`).join(' · ')}</div>` : ''}
          ${po.invoices.length ? `<div class="muted">Invoices: ${po.invoices.map((i) => `${esc(i.invoice_no)}: ${esc(i.match_status)} (diff ${i.diff_qty} pcs, ${formatINR(i.diff_amount)})`).join(' · ')}</div>` : ''}
        </div>
      `).join('')}
    `;
    }
    return `
    <div class="portal-shell">
      <aside class="sidebar">
        <button class="b-tab-btn ${tab === 'requests' ? 'active' : ''}" data-btab="requests">Requests</button>
        <button class="b-tab-btn ${tab === 'compare' ? 'active' : ''}" data-btab="compare">Compare</button>
        <button class="b-tab-btn ${tab === 'approvals' ? 'active' : ''}" data-btab="approvals">Approvals</button>
        <button class="b-tab-btn ${tab === 'pos' ? 'active' : ''}" data-btab="pos">Purchase Orders</button>
      </aside>
      <section>${content}</section>
    </div>
  `;
}
