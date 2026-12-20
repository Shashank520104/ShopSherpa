import { esc, type AppState } from '../models/store.js';

export function renderShell(state: AppState, bodyHtml: string, calmMode: boolean = false): string {
  const userLabel = state.user ? `${esc(state.user.name)} (${esc(state.organization?.name || '')})` : 'Guest';
  const roles = state.user?.roles || [];
  const isMerchant = roles.includes('merchant_owner') || roles.includes('catalogue_manager') || roles.includes('supplier_user');
  const isBusiness = roles.includes('business_requester') || roles.includes('purchase_approver');
  const isOps = roles.includes('platform_operator');

  if (calmMode) {
    return `
      <header class="topbar">
        <div class="brand" data-nav="/search">
          <span class="brand-mark">S</span>
          <span>ShopSherpa</span>
        </div>
        <div>${esc(state.user?.name || '')}</div>
      </header>
      <main class="container-calm">
        ${state.flash ? `<div class="notice-amber">${esc(state.flash)}</div>` : ''}
        ${state.error ? `<div class="notice-error">${esc(state.error)}</div>` : ''}
        ${bodyHtml}
      </main>
    `;
  }

  return `
    <header class="topbar">
      <div class="brand" data-nav="/search">
        <span class="brand-mark">S</span>
        <span>ShopSherpa</span>
      </div>
      <div class="row-gap">
        <span class="muted" style="color:#D6D3D1">${userLabel}</span>
        ${state.user
          ? `<button class="btn btn-sm" id="btn-logout">Sign out</button>`
          : `<button class="btn btn-sm btn-primary" data-nav="/login">Sign in</button>`}
      </div>
    </header>
    <nav class="nav-strip">
      <button class="nav-tab ${state.route === '/search' ? 'active' : ''}" data-nav="/search">Results</button>
      <button class="nav-tab ${state.route === '/agents' ? 'active' : ''}" data-nav="/agents">My agents</button>
      <button class="nav-tab ${state.route === '/orders' ? 'active' : ''}" data-nav="/orders">Orders</button>
      ${isBusiness || !state.user ? `<button class="nav-tab ${state.route === '/business' ? 'active' : ''}" data-nav="/business">For business</button>` : ''}
      ${isMerchant || !state.user ? `<button class="nav-tab ${state.route === '/merchant' ? 'active' : ''}" data-nav="/merchant">Merchant portal</button>` : ''}
      ${isOps || !state.user ? `<button class="nav-tab ${state.route === '/ops' ? 'active' : ''}" data-nav="/ops">Operations</button>` : ''}
    </nav>
    <main class="container">
      ${state.flash ? `<div class="notice-amber">${esc(state.flash)}</div>` : ''}
      ${state.error ? `<div class="notice-error">${esc(state.error)}</div>` : ''}
      ${bodyHtml}
    </main>
  `;
}

export function renderLoginModal(demoAccounts: Array<{ email: string; name: string; roles: string[] }> = []): string {
  return `
    <div class="container-calm">
      <div class="card">
        <h2 style="margin-top:0">Sign in to ShopSherpa</h2>
        <form id="login-form">
          <div class="field-group">
            <label>Email</label>
            <input type="email" name="email" required value="neha@example.in">
          </div>
          <div class="field-group">
            <label>Password</label>
            <input type="password" name="password" required value="sherpa123">
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%">Sign in</button>
        </form>
        ${demoAccounts.length ? `
          <div style="margin-top:1.25rem">
            <div class="muted" style="margin-bottom:0.5rem">Quick demo accounts (password: <code>sherpa123</code>):</div>
            <div class="row-gap">
              ${demoAccounts.map((a) => `
                <button class="btn btn-sm demo-login-btn" data-email="${esc(a.email)}">
                  ${esc(a.name)} (${esc(a.roles.join(', '))})
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}
