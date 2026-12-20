import { esc, formatINR } from '../models/store.js';
export function renderMerchantView(state) {
    const m = state.merchantData?.merchant;
    const tasks = state.merchantData?.tasks;
    const tab = state.merchantTab || 'tasks';
    if (!m) {
        return `<div class="card muted">Sign in as a merchant owner or catalogue manager (e.g. <code>ashok@sahyadri.in</code> or <code>pallavi@sahyadri.in</code>) to view the Merchant Portal.</div>`;
    }
    let content = '';
    if (tab === 'tasks') {
        const orders = state.orders || [];
        const rel = m.reliability;
        content = `
      <h2 style="margin-top:0">Good morning. Tasks for ${esc(m.trade_name)}</h2>
      <div class="grid-3" style="margin-bottom:1rem">
        <div class="card">
          <div class="muted">Orders to pack</div>
          <div class="price-large">${tasks?.orders_to_pack || 0}</div>
        </div>
        <div class="card">
          <div class="muted">Open returns</div>
          <div class="price-large">${tasks?.open_returns || 0}</div>
        </div>
        <div class="card">
          <div class="muted">Products hidden (&gt;72h)</div>
          <div class="price-large">${tasks?.stale_offers_hidden || 0}</div>
        </div>
      </div>

      <div class="card">
        <h3 style="margin-top:0">Orders by promised date</h3>
        ${orders.length === 0 ? `<div class="muted">No orders yet.</div>` : `
          <table>
            <thead>
              <tr><th>Order</th><th>Item</th><th>Total</th><th>Promise</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${orders.map((o) => `
                <tr>
                  <td class="mono">${esc(o.order_no)}</td>
                  <td>${esc(o.title)}</td>
                  <td>${formatINR(o.total)}</td>
                  <td>${esc(o.promised_date)}</td>
                  <td><span class="badge badge-blue">${esc(o.status)}</span></td>
                  <td>
                    ${o.status === 'ordered' ? `<button class="btn btn-sm btn-primary m-order-action" data-order="${esc(o.order_no)}" data-action="accept">Accept</button>` : ''}
                    ${o.status === 'accepted' ? `<button class="btn btn-sm m-order-action" data-order="${esc(o.order_no)}" data-action="pack">Pack</button>` : ''}
                    ${o.status === 'packed' ? `<button class="btn btn-sm btn-primary m-order-ship" data-order="${esc(o.order_no)}">Ship</button>` : ''}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `}
      </div>

      <div class="card">
        <h3 style="margin-top:0">Why is your reliability ${rel?.score ?? 'New seller'}?</h3>
        <table>
          <thead><tr><th>Part</th><th>Last ${m.total_orders} orders</th><th>Effect</th></tr></thead>
          <tbody>
            <tr><td>Cancelled, no stock</td><td>${rel?.cancellation_pct ?? 0}%</td><td>-${Math.round((rel?.cancellation_pct ?? 0) * 3)}</td></tr>
            <tr><td>Delivered late</td><td>${rel?.late_pct ?? 0}%</td><td>-${Math.round((rel?.late_pct ?? 0) * 2)}</td></tr>
          </tbody>
        </table>
      </div>
    `;
    }
    else if (tab === 'feeds') {
        const feeds = state.feedsData || [];
        const f = feeds[0];
        content = `
      <div class="row-between" style="margin-bottom:0.75rem">
        <h2 style="margin:0">${f ? esc(f.name) : 'Product Feeds'}</h2>
        ${f ? `<span class="badge badge-green">${esc(f.status)}, every ${f.schedule_hours} hours</span>` : ''}
      </div>
      ${f ? `
        <div class="card">
          <h3 style="margin-top:0">Upload &amp; Test CSV Feed</h3>
          <form id="feed-upload-form">
            <input type="hidden" name="feed_id" value="${esc(f.id)}">
            <div class="field-group">
              <label>Paste CSV rows (sku,title,category,variant,price,stock,pin_codes,updated_at)</label>
              <textarea name="csv_content" rows="5" class="mono">sku,title,category,variant,price,stock,pin_codes,updated_at
VAYU-750-R3,Vayu 750W Mixer Grinder,Mixer grinders,Red 3 jar,3499,12,411001-411062,2026-12-20T09:00:00+05:30
VAYU-750-B3,Vayu 750W Mixer Grinder,Mixer grinders,Black 3 jar,3499,0,411001-411062,2026-12-20T09:00:00+05:30
KET-15L,Steel Kettle 1.5 L,Kettles,Steel,-899,8,411001-411062,2026-12-20T09:00:00+05:30</textarea>
            </div>
            <div class="row-gap">
              <button type="button" class="btn" id="btn-test-feed">Test run</button>
              <button type="submit" class="btn btn-primary">Run live import</button>
            </div>
          </form>
        </div>

        <div class="card">
          <h3 style="margin-top:0">Last runs</h3>
          <table>
            <thead><tr><th>Time</th><th>Rows</th><th>Accepted</th><th>Changed</th><th>Rejected</th><th>Status</th><th>Errors</th></tr></thead>
            <tbody>
              ${(f.runs || []).map((r) => `
                <tr>
                  <td>${esc(String(r.created_at).slice(0, 16).replace('T', ' '))}</td>
                  <td>${r.rows}</td>
                  <td>${r.accepted}</td>
                  <td>${r.changed}</td>
                  <td>${r.rejected_count}</td>
                  <td><span class="badge ${r.status === 'done' ? 'badge-green' : 'badge-red'}">${esc(r.status)}</span></td>
                  <td>${r.errors_file ? `<a href="${esc(r.errors_file)}" class="btn btn-sm">Download CSV</a>` : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : `<div class="card muted">No feeds configured.</div>`}
    `;
    }
    else if (tab === 'products') {
        const prods = state.merchantProducts || [];
        content = `
      <h2 style="margin-top:0">Products &amp; Offers</h2>
      <div class="card">
        <table>
          <thead><tr><th>SKU</th><th>Title</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th></tr></thead>
          <tbody>
            ${prods.map((p) => `
              <tr>
                <td class="mono">${esc(p.sku)}</td>
                <td>${esc(p.title)}</td>
                <td>${esc(p.category_name)}</td>
                <td>${formatINR(p.price_paise / 100)}</td>
                <td>${p.stock}</td>
                <td><span class="badge badge-green">${esc(p.offer_status)}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    }
    else if (tab === 'returns') {
        const rets = state.merchantReturns || [];
        content = `
      <h2 style="margin-top:0">Customer Returns</h2>
      ${rets.length === 0 ? `<div class="card muted">No open returns.</div>` : rets.map((r) => `
        <div class="card row-between">
          <div>
            <strong class="mono">${esc(r.order_no)}</strong> — ${esc(r.reason)} (${esc(r.solution)})
            <div class="muted">Buyer: ${esc(r.buyer_name)} · Status: ${esc(r.status)}</div>
          </div>
          ${r.status === 'requested' ? `
            <div class="row-gap">
              <button class="btn btn-sm btn-primary m-return-decide" data-id="${esc(r.id)}" data-decision="approve">Approve</button>
              <button class="btn btn-sm btn-danger m-return-decide" data-id="${esc(r.id)}" data-decision="reject">Reject</button>
            </div>
          ` : ''}
        </div>
      `).join('')}
    `;
    }
    else if (tab === 'settings') {
        content = `
      <h2 style="margin-top:0">Settings &amp; Delivery Rules</h2>
      <div class="card">
        <div class="row-between">
          <div><strong>${esc(m.legal_name)}</strong> (GSTIN: <span class="mono">${esc(m.gstin || 'N/A')}</span>)</div>
          <span class="badge badge-green">${esc(m.status)}</span>
        </div>
        <div class="muted" style="margin-top:0.35rem">${esc(m.address)}, PIN ${esc(m.pin_code)} · Return rule: ${esc(m.return_rule)}</div>
        <h4 style="margin-bottom:0.5rem">Delivery rules</h4>
        <table>
          <thead><tr><th>Area</th><th>PIN range</th><th>Days</th><th>Charge</th><th>Free above</th></tr></thead>
          <tbody>
            ${(m.delivery_rules || []).map((r) => `
              <tr>
                <td>${esc(r.area_name)}</td>
                <td class="mono">${esc(r.pin_start)}–${esc(r.pin_end)}</td>
                <td>${r.packing_days + r.travel_days}d</td>
                <td>${formatINR(r.charge)}</td>
                <td>${formatINR(r.free_above)}</td>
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
        <button class="m-tab-btn ${tab === 'tasks' ? 'active' : ''}" data-mtab="tasks">Tasks &amp; Orders</button>
        <button class="m-tab-btn ${tab === 'products' ? 'active' : ''}" data-mtab="products">Products</button>
        <button class="m-tab-btn ${tab === 'feeds' ? 'active' : ''}" data-mtab="feeds">Feeds</button>
        <button class="m-tab-btn ${tab === 'returns' ? 'active' : ''}" data-mtab="returns">Returns</button>
        <button class="m-tab-btn ${tab === 'settings' ? 'active' : ''}" data-mtab="settings">Settings</button>
      </aside>
      <section>${content}</section>
    </div>
  `;
}
