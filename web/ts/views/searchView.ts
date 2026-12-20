import { esc, formatINR, type AppState } from '../models/store.js';

export function renderSearchView(state: AppState): string {
  const res = state.searchResult;
  const u = res?.understood || {};
  const chips: Array<{ key: string; label: string }> = [];
  if (u.category) chips.push({ key: 'category', label: String(u.category).replace(/_/g, ' ') });
  for (const a of u.attributes || []) {
    chips.push({ key: `attr:${a.name}`, label: `${a.value} W` });
  }
  if (u.max_landed_cost) chips.push({ key: 'max_landed_cost', label: `up to ${formatINR(u.max_landed_cost)} incl. delivery` });
  if (u.deliver_by) chips.push({ key: 'deliver_by', label: `by ${u.deliver_by}` });

  const offers: any[] = res?.offers || [];
  const leftOut: any[] = res?.left_out || [];
  const compared = offers.filter((o) => state.compareIds.includes(o.offer_id));

  return `
    <section class="search-hero">
      <form class="search-form" id="search-form">
        <input class="search-input" id="search-query-input" type="text" value="${esc(state.searchQuery)}" placeholder="Describe what you need, e.g. 750 watt mixer grinder under 4000 by Saturday">
        <input class="pin-input" id="search-pin-input" type="text" maxlength="6" value="${esc(state.pinCode)}" placeholder="PIN code" title="6-digit PIN code">
        <button type="button" class="btn" id="btn-voice" title="Voice input">Speak</button>
        <button type="submit" class="btn btn-primary">Search</button>
      </form>
      ${chips.length ? `
        <div class="chips-bar">
          <span class="muted">We understood:</span>
          ${chips.map((c) => `
            <span class="chip">${esc(c.label)} <button type="button" class="remove-chip-btn" data-chip="${esc(c.key)}">×</button></span>
          `).join('')}
        </div>
      ` : ''}
    </section>

    ${res?.note ? `<div class="notice-amber">${esc(res.note)}</div>` : ''}

    ${state.loading ? `<div class="card muted">Searching offers and checking stock freshness...</div>` : ''}

    ${!state.loading && res && offers.length === 0 ? `
      <div class="card">
        <h3 style="margin-top:0">No offers match all your filters</h3>
        <p class="muted">
          ${leftOut.length > 0
            ? `Without the date or price limit there ${leftOut.length === 1 ? 'is 1 offer' : `are ${leftOut.length} offers`}.`
            : res.lowest_real_price
              ? `The lowest real price available is ${formatINR(res.lowest_real_price)}.`
              : 'Try removing a filter chip above.'}
        </p>
      </div>
    ` : ''}

    ${offers.map((o, idx) => {
      const freshBadge = o.freshness_tier === 'fresh'
        ? `<span class="badge badge-green">Stock confirmed ${o.stock_age_min}m ago</span>`
        : o.freshness_tier === 'getting_old'
          ? `<span class="badge badge-amber">Stock to be confirmed</span>`
          : `<span class="badge badge-amber">Stock is ${Math.max(1, Math.round(o.stock_age_min / 1440))} days old</span>`;

      return `
        <article class="card offer-card">
          <div class="offer-thumb">${esc(o.variant_label || o.title)}</div>
          <div>
            <div class="row-gap">
              <strong style="font-size:1.05rem; cursor:pointer" class="open-product-btn" data-product="${esc(o.product_id)}">${esc(o.title)}</strong>
              ${o.has_suggested_attr ? `<span class="badge badge-amber">Not confirmed by seller</span>` : ''}
            </div>
            <div class="row-gap" style="margin-top:0.25rem">
              <span class="muted">${esc(o.seller)}</span>
              ${o.reliability_score !== null ? `<span class="badge badge-green">Reliability ${o.reliability_score}</span>` : `<span class="badge badge-blue">New seller</span>`}
            </div>
            <div style="margin-top:0.4rem">
              ${freshBadge}
              <span class="muted" style="margin-left:0.5rem">${esc(o.return_rule)}</span>
            </div>
            <div class="why-box">
              <strong>${idx === 0 ? 'Why first?' : 'Why here?'}</strong>
              ${esc(o.why.for)}. ${o.why.against && o.why.against !== 'None' ? esc(o.why.against) + '.' : ''}
            </div>
          </div>
          <div style="text-align:right; min-width:160px">
            <div class="price-large">${formatINR(o.landed_cost)}</div>
            <div class="muted">${o.delivery === 0 ? 'all included' : `${formatINR(o.price)} + ${formatINR(o.delivery)} delivery`}</div>
            <div style="margin:0.35rem 0">
              <span class="badge badge-green">Arrives ${esc(o.arrives)}</span>
            </div>
            <div class="row-gap" style="justify-content:flex-end; margin-top:0.6rem">
              <button class="btn btn-sm toggle-compare-btn" data-offer="${esc(o.offer_id)}">
                ${state.compareIds.includes(o.offer_id) ? 'Compared' : 'Compare'}
              </button>
              <button class="btn btn-sm btn-primary choose-offer-btn" data-offer="${esc(o.offer_id)}">Choose</button>
            </div>
          </div>
        </article>
      `;
    }).join('')}

    ${leftOut.length > 0 ? `
      <div class="card muted">
        ${leftOut.length} more offer(s) filtered out:
        ${leftOut.map((l) => `${esc(l.seller || l.title)} (${esc(l.reason)})`).join(' · ')}
      </div>
    ` : ''}

    ${compared.length >= 2 ? `
      <div class="card">
        <h3 style="margin-top:0">Side-by-side comparison</h3>
        <table>
          <thead>
            <tr>
              <th>Fact</th>
              ${compared.map((c) => `<th>${esc(c.seller)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            <tr><td>Landed cost</td>${compared.map((c) => `<td><strong>${formatINR(c.landed_cost)}</strong></td>`).join('')}</tr>
            <tr><td>Delivery</td>${compared.map((c) => `<td>${c.delivery === 0 ? 'Free' : formatINR(c.delivery)}</td>`).join('')}</tr>
            <tr><td>Arrives</td>${compared.map((c) => `<td>${esc(c.arrives)}</td>`).join('')}</tr>
            <tr><td>Freshness</td>${compared.map((c) => `<td>${esc(String(c.freshness_tier).replace(/_/g, ' '))}</td>`).join('')}</tr>
            <tr><td>Score</td>${compared.map((c) => `<td>${c.score}</td>`).join('')}</tr>
          </tbody>
        </table>
      </div>
    ` : ''}
  `;
}

export function renderProductView(state: AppState): string {
  const p = state.activeProduct;
  if (!p) return `<div class="card muted">Loading product...</div>`;
  return `
    <div style="margin-bottom:0.75rem">
      <button class="btn btn-sm" data-nav="/search">Back to results</button>
    </div>
    <div class="card">
      <div class="row-between">
        <div>
          <h2 style="margin:0">${esc(p.title)}</h2>
          <div class="muted">${esc(p.brand)} · Model ${esc(p.model_number)} · Made in ${esc(p.country_of_origin)}</div>
        </div>
        <span class="badge badge-green">Data quality ${p.data_quality}%</span>
      </div>
      <div style="margin-top:1rem">
        <strong>Product facts</strong>
        <div class="row-gap" style="margin-top:0.4rem">
          ${(p.attributes as any[]).map((a) => `
            <span class="badge ${a.status === 'confirmed' ? 'badge-blue' : 'badge-amber'}">
              ${esc(a.name)}: ${esc(a.value)} ${esc(a.unit)} (${esc(a.source)})
            </span>
          `).join('')}
        </div>
      </div>
    </div>
    <h3>Offers from merchants</h3>
    ${(p.offers as any[]).map((o) => `
      <div class="card row-between">
        <div>
          <strong>${esc(o.seller)}</strong>
          <div class="muted">${esc(o.variant_label)} · Stock: ${o.stock} · ${esc(o.return_rule)}</div>
        </div>
        <div class="row-gap">
          <div class="price-large">${formatINR(o.price)}</div>
          <button class="btn btn-primary choose-offer-btn" data-offer="${esc(o.offer_id)}">Choose</button>
        </div>
      </div>
    `).join('')}
  `;
}
