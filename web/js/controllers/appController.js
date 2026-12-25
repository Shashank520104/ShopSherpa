import { apiFetch } from '../models/api.js';
import { store } from '../models/store.js';
import { renderShell, renderLoginModal } from '../views/layoutView.js';
import { renderSearchView, renderProductView } from '../views/searchView.js';
import { renderApprovalView } from '../views/approvalView.js';
import { renderAgentsView } from '../views/agentsView.js';
import { renderOrdersView } from '../views/ordersView.js';
import { renderMerchantView } from '../views/merchantView.js';
import { renderBusinessView } from '../views/businessView.js';
import { renderOpsView } from '../views/opsView.js';
const root = document.getElementById('app');
let demoAccountsCache = [];
function render() {
    let body = '';
    let calm = false;
    if (store.route === '/login') {
        root.innerHTML = renderLoginModal(demoAccountsCache);
        bindEvents();
        return;
    }
    if (store.route.startsWith('/approve/')) {
        calm = true;
        body = renderApprovalView(store);
    }
    else if (store.route.startsWith('/product/')) {
        body = renderProductView(store);
    }
    else if (store.route === '/agents') {
        body = renderAgentsView(store);
    }
    else if (store.route === '/orders') {
        body = renderOrdersView(store);
    }
    else if (store.route === '/merchant') {
        body = renderMerchantView(store);
    }
    else if (store.route === '/business') {
        body = renderBusinessView(store);
    }
    else if (store.route === '/ops') {
        body = renderOpsView(store);
    }
    else {
        body = renderSearchView(store);
    }
    root.innerHTML = renderShell(store, body, calm);
    bindEvents();
}
async function navigate(path) {
    store.route = path;
    store.error = null;
    store.flash = null;
    if (window.location.pathname !== path) {
        window.history.pushState({}, '', path);
    }
    try {
        if (path === '/search' && !store.searchResult) {
            await runSearch();
        }
        else if (path.startsWith('/product/')) {
            const id = path.split('/')[2];
            const data = await apiFetch(`/api/v1/products/${id}`);
            store.activeProduct = data.product;
        }
        else if (path.startsWith('/approve/')) {
            const qid = path.split('/')[2];
            if (!store.user) {
                store.route = '/login';
                render();
                return;
            }
            const [qData, addrData] = await Promise.all([
                apiFetch(`/api/v1/quotes/${qid}`),
                apiFetch('/api/v1/addresses')
            ]);
            store.activeQuote = qData;
            store.addresses = addrData.addresses || [];
        }
        else if (path === '/agents' && store.user) {
            const [pData, aData] = await Promise.all([
                apiFetch('/api/v1/agent-profiles'),
                apiFetch('/api/v1/agent-apps')
            ]);
            store.profiles = pData.profiles || [];
            store.apps = aData.apps || [];
        }
        else if (path === '/orders' && store.user) {
            const oData = await apiFetch('/api/v1/orders');
            store.orders = oData.orders || [];
        }
        else if (path === '/merchant' && store.user) {
            await loadMerchantData();
        }
        else if (path === '/business' && store.user) {
            await loadBusinessData();
        }
        else if (path === '/ops' && store.user) {
            await loadOpsData();
        }
    }
    catch (err) {
        store.error = err.message;
    }
    render();
}
async function runSearch(overrideFilters = null) {
    store.loading = true;
    render();
    try {
        const body = overrideFilters
            ? { filters: overrideFilters, deliver_to: store.pinCode }
            : { query: store.searchQuery, deliver_to: store.pinCode, today: new Date().toISOString().slice(0, 10) };
        store.searchResult = await apiFetch('/api/v1/search', { method: 'POST', body });
    }
    catch (err) {
        store.error = err.message;
    }
    finally {
        store.loading = false;
        render();
    }
}
async function loadMerchantData() {
    const [mData, oData, fData, pData, rData] = await Promise.all([
        apiFetch('/api/v1/merchant/me').catch(() => null),
        apiFetch('/api/v1/orders').catch(() => ({ orders: [] })),
        apiFetch('/api/v1/merchant/feeds').catch(() => ({ feeds: [] })),
        apiFetch('/api/v1/merchant/products').catch(() => ({ products: [] })),
        apiFetch('/api/v1/merchant/returns').catch(() => ({ returns: [] }))
    ]);
    store.merchantData = mData;
    store.orders = oData.orders || [];
    store.feedsData = fData.feeds || [];
    store.merchantProducts = pData.products || [];
    store.merchantReturns = rData.returns || [];
}
async function loadBusinessData() {
    const [rData, aData, poData] = await Promise.all([
        apiFetch('/api/v1/rfqs').catch(() => ({ rfqs: [] })),
        apiFetch('/api/v1/approvals').catch(() => ({ approvals: [] })),
        apiFetch('/api/v1/purchase-orders').catch(() => ({ purchase_orders: [] }))
    ]);
    store.rfqs = rData.rfqs || [];
    store.approvals = aData.approvals || [];
    store.purchaseOrders = poData.purchase_orders || [];
}
async function loadOpsData() {
    const [mData, jData, aData, auData] = await Promise.all([
        apiFetch('/api/v1/ops/merchants').catch(() => ({ merchants: [] })),
        apiFetch('/api/v1/ops/joins').catch(() => ({ joins: [] })),
        apiFetch('/api/v1/ops/agents').catch(() => ({ agents: [] })),
        apiFetch('/api/v1/ops/audit').catch(() => ({ events: [] }))
    ]);
    store.opsMerchants = mData.merchants || [];
    store.opsJoins = jData.joins || [];
    store.opsAgents = aData.agents || [];
    store.opsAudit = auData.events || [];
}
function bindEvents() {
    document.querySelectorAll('[data-nav]').forEach((el) => {
        el.addEventListener('click', () => navigate(el.dataset.nav));
    });
    const logoutBtn = document.getElementById('btn-logout');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            await apiFetch('/api/v1/auth/logout', { method: 'POST' }).catch(() => { });
            store.user = null;
            store.organization = null;
            navigate('/search');
        });
    }
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(loginForm);
            try {
                const res = await apiFetch('/api/v1/auth/login', {
                    method: 'POST',
                    body: { email: fd.get('email'), password: fd.get('password') }
                });
                store.user = res.user;
                store.organization = res.organization;
                const roles = res.user.roles || [];
                if (roles.includes('platform_operator'))
                    navigate('/ops');
                else if (roles.includes('merchant_owner') || roles.includes('catalogue_manager'))
                    navigate('/merchant');
                else if (roles.includes('business_requester') || roles.includes('purchase_approver') || roles.includes('supplier_user'))
                    navigate('/business');
                else
                    navigate('/search');
            }
            catch (err) {
                alert(err.message);
            }
        });
    }
    document.querySelectorAll('.demo-login-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const email = btn.dataset.email;
            const res = await apiFetch('/api/v1/auth/login', {
                method: 'POST',
                body: { email, password: 'sherpa123' }
            });
            store.user = res.user;
            store.organization = res.organization;
            const roles = res.user.roles || [];
            if (roles.includes('platform_operator'))
                navigate('/ops');
            else if (roles.includes('merchant_owner') || roles.includes('catalogue_manager'))
                navigate('/merchant');
            else if (roles.includes('business_requester') || roles.includes('purchase_approver') || roles.includes('supplier_user'))
                navigate('/business');
            else
                navigate('/search');
        });
    });
    const searchForm = document.getElementById('search-form');
    if (searchForm) {
        searchForm.addEventListener('submit', (e) => {
            e.preventDefault();
            store.searchQuery = document.getElementById('search-query-input').value;
            store.pinCode = document.getElementById('search-pin-input').value;
            runSearch();
        });
    }
    const voiceBtn = document.getElementById('btn-voice');
    if (voiceBtn) {
        voiceBtn.addEventListener('click', () => {
            const w = window;
            const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
            if (!SR) {
                store.flash = 'Browser speech input not available here; type your need above.';
                render();
                return;
            }
            const rec = new SR();
            rec.lang = 'en-IN';
            rec.onresult = (ev) => {
                store.searchQuery = ev.results[0][0].transcript;
                runSearch();
            };
            rec.start();
        });
    }
    document.querySelectorAll('.remove-chip-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const u = structuredClone(store.searchResult?.understood || {});
            const k = btn.dataset.chip;
            if (k === 'category')
                delete u.category;
            else if (k === 'max_landed_cost')
                delete u.max_landed_cost;
            else if (k === 'deliver_by')
                delete u.deliver_by;
            else if (k.startsWith('attr:')) {
                const attrName = k.slice(5);
                u.attributes = (u.attributes || []).filter((a) => a.name !== attrName);
            }
            runSearch(u);
        });
    });
    document.querySelectorAll('.toggle-compare-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.offer;
            if (store.compareIds.includes(id)) {
                store.compareIds = store.compareIds.filter((x) => x !== id);
            }
            else if (store.compareIds.length < 3) {
                store.compareIds.push(id);
            }
            render();
        });
    });
    document.querySelectorAll('.open-product-btn').forEach((btn) => {
        btn.addEventListener('click', () => navigate(`/product/${btn.dataset.product}`));
    });
    document.querySelectorAll('.choose-offer-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            if (!store.user) {
                navigate('/login');
                return;
            }
            try {
                const q = await apiFetch('/api/v1/quotes', {
                    method: 'POST',
                    headers: { 'Idempotency-Key': 'web-' + Date.now() },
                    body: { offer_id: btn.dataset.offer, quantity: 1, deliver_to: store.pinCode }
                });
                navigate(`/approve/${q.quote_id}`);
            }
            catch (err) {
                store.error = err.message;
                render();
            }
        });
    });
    const refreshBtn = document.getElementById('btn-refresh-quote');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', async () => {
            const res = await apiFetch(`/api/v1/quotes/${refreshBtn.dataset.quote}/refresh`, { method: 'POST', body: {} });
            navigate(`/approve/${res.quote.quote_id}`);
        });
    }
    const declineBtn = document.getElementById('btn-decline-quote');
    if (declineBtn) {
        declineBtn.addEventListener('click', async () => {
            await apiFetch(`/api/v1/quotes/${declineBtn.dataset.quote}/decline`, { method: 'POST', body: {} });
            store.flash = 'Declined. Reserved stock has been released.';
            navigate('/search');
        });
    }
    const approveBtn = document.getElementById('btn-approve-pay');
    if (approveBtn) {
        approveBtn.addEventListener('click', async () => {
            const addrId = document.getElementById('approve-address').value;
            const method = document.getElementById('approve-method').value;
            try {
                const res = await apiFetch(`/api/v1/quotes/${approveBtn.dataset.quote}/approve`, {
                    method: 'POST',
                    headers: { 'Idempotency-Key': 'apr-' + Date.now() },
                    body: {
                        approved_total: Number(approveBtn.dataset.total),
                        address_id: addrId,
                        payment_method: method
                    }
                });
                const done = await apiFetch(`/api/v1/payments/${res.payment.id}/complete-demo`, { method: 'POST', body: {} });
                store.flash = `Paid. Order ${done.order_no} created.`;
                navigate('/orders');
            }
            catch (err) {
                store.error = err.message;
                render();
            }
        });
    }
    const toggleConnect = document.getElementById('btn-toggle-connect');
    if (toggleConnect) {
        toggleConnect.addEventListener('click', () => {
            const panel = document.getElementById('connect-agent-panel');
            panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
        });
    }
    const connectForm = document.getElementById('connect-agent-form');
    if (connectForm) {
        connectForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(connectForm);
            const res = await apiFetch('/api/v1/agent-profiles', {
                method: 'POST',
                body: {
                    agent_app_id: fd.get('agent_app_id'),
                    per_order_limit: Number(fd.get('per_order_limit')),
                    monthly_limit: Number(fd.get('monthly_limit')),
                    expires_at: String(fd.get('expires_at')) + 'T23:59:59Z'
                }
            });
            store.flash = `Agent connected. Short-lived token: ${res.token}`;
            navigate('/agents');
        });
    }
    document.querySelectorAll('.stop-profile-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const res = await apiFetch(`/api/v1/agent-profiles/${btn.dataset.profile}/revoke`, { method: 'POST', body: {} });
            store.flash = `Agent stopped. ${res.cancelled_requests} open request(s) cancelled.`;
            navigate('/agents');
        });
    });
    document.querySelectorAll('.cancel-order-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            try {
                await apiFetch(`/api/v1/orders/${btn.dataset.order}/cancel`, { method: 'POST', body: {} });
                store.flash = `Order ${btn.dataset.order} cancelled.`;
                navigate('/orders');
            }
            catch (err) {
                store.error = err.message;
                render();
            }
        });
    });
    document.querySelectorAll('.request-return-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            await apiFetch(`/api/v1/orders/${btn.dataset.order}/returns`, {
                method: 'POST',
                body: { reason: 'Arrived damaged', fault_type: 'seller_fault', solution: 'replace', photos: ['damage.jpg'] }
            });
            store.flash = 'Return requested.';
            navigate('/orders');
        });
    });
    document.querySelectorAll('.m-tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            store.merchantTab = btn.dataset.mtab;
            render();
        });
    });
    document.querySelectorAll('.m-order-action').forEach((btn) => {
        btn.addEventListener('click', async () => {
            await apiFetch(`/api/v1/orders/${btn.dataset.order}/merchant-action`, {
                method: 'POST',
                body: { action: btn.dataset.action }
            });
            await loadMerchantData();
            render();
        });
    });
    document.querySelectorAll('.m-order-ship').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const trk = window.prompt('Enter tracking number:', 'TRK-' + Math.floor(100000 + Math.random() * 900000));
            if (!trk)
                return;
            await apiFetch(`/api/v1/orders/${btn.dataset.order}/merchant-action`, {
                method: 'POST',
                body: { action: 'ship', tracking_no: trk }
            });
            await loadMerchantData();
            render();
        });
    });
    const feedForm = document.getElementById('feed-upload-form');
    if (feedForm) {
        const runMode = async (mode) => {
            const fd = new FormData(feedForm);
            try {
                const res = await apiFetch(`/api/v1/merchant/feeds/${fd.get('feed_id')}/runs`, {
                    method: 'POST',
                    body: { csv_content: fd.get('csv_content'), kind: 'full', mode, now: '2026-12-20T10:00:00+05:30' }
                });
                store.flash = `${mode.toUpperCase()} run complete: ${res.accepted} accepted, ${res.changed} changed, ${res.rejected_count} rejected.`;
                await loadMerchantData();
                render();
            }
            catch (err) {
                store.error = err.message;
                render();
            }
        };
        feedForm.addEventListener('submit', (e) => { e.preventDefault(); runMode('live'); });
        document.getElementById('btn-test-feed')?.addEventListener('click', () => runMode('test'));
    }
    document.querySelectorAll('.m-return-decide').forEach((btn) => {
        btn.addEventListener('click', async () => {
            await apiFetch(`/api/v1/merchant/returns/${btn.dataset.id}/decision`, {
                method: 'POST',
                body: { decision: btn.dataset.decision }
            });
            await loadMerchantData();
            render();
        });
    });
    document.querySelectorAll('.b-tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            store.businessTab = btn.dataset.btab;
            render();
        });
    });
    document.querySelectorAll('.open-compare-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            try {
                store.selectedRfqComparison = await apiFetch(`/api/v1/rfqs/${btn.dataset.rfq}/comparison?now=2026-12-20T00:00:00Z`);
                store.businessTab = 'compare';
                render();
            }
            catch (err) {
                store.error = err.message;
                render();
            }
        });
    });
    const recForm = document.getElementById('recommend-award-form');
    if (recForm) {
        recForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(recForm);
            const res = await apiFetch(`/api/v1/rfqs/${recForm.dataset.rfq}/award`, {
                method: 'POST',
                body: { merchant_id: fd.get('merchant_id'), reason: fd.get('reason'), now: '2026-12-20T00:00:00Z' }
            });
            store.flash = res.message || 'Award recommended.';
            await loadBusinessData();
            store.businessTab = 'approvals';
            render();
        });
    }
    document.querySelectorAll('.decide-approval-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const comment = document.getElementById(`app-comment-${btn.dataset.id}`)?.value || '';
            try {
                const res = await apiFetch(`/api/v1/approvals/${btn.dataset.id}/decision`, {
                    method: 'POST',
                    body: { decision: btn.dataset.decision, comment }
                });
                store.flash = res.purchase_order ? `${res.purchase_order.po_no} sent to supplier.` : 'Decision recorded.';
                await loadBusinessData();
                render();
            }
            catch (err) {
                store.error = err.message;
                render();
            }
        });
    });
    document.querySelectorAll('.supplier-quote-form').forEach((form) => {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            await apiFetch(`/api/v1/rfqs/${form.dataset.rfq}/quotes`, {
                method: 'POST',
                body: {
                    unit_price: Number(fd.get('unit_price')),
                    freight: Number(fd.get('freight')),
                    delivery_days: Number(fd.get('delivery_days'))
                }
            });
            store.flash = 'Sealed quotation submitted.';
            render();
        });
    });
    document.querySelectorAll('.o-tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            store.opsTab = btn.dataset.otab;
            render();
        });
    });
    document.querySelectorAll('.ops-merchant-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            await apiFetch(`/api/v1/ops/merchants/${btn.dataset.id}/decision`, {
                method: 'POST',
                body: { decision: btn.dataset.decision, note: 'Reviewed by operator' }
            });
            await loadOpsData();
            render();
        });
    });
    document.querySelectorAll('.ops-join-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            await apiFetch(`/api/v1/ops/joins/${btn.dataset.id}/decision`, {
                method: 'POST',
                body: { decision: btn.dataset.decision }
            });
            await loadOpsData();
            render();
        });
    });
    document.querySelectorAll('.ops-stop-agent-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const note = window.prompt('Reason for stopping agent:');
            if (!note)
                return;
            await apiFetch(`/api/v1/ops/agents/${btn.dataset.id}/stop`, {
                method: 'POST',
                body: { note }
            });
            await loadOpsData();
            render();
        });
    });
}
async function init() {
    try {
        const me = await apiFetch('/api/v1/me').catch(() => null);
        if (me) {
            store.user = me.user;
            store.organization = me.organization;
        }
        const demos = await apiFetch('/api/v1/auth/demo-accounts').catch(() => ({ accounts: [] }));
        demoAccountsCache = demos.accounts || [];
    }
    catch (_) { }
    const p = window.location.pathname;
    navigate(p === '/' ? '/search' : p);
}
window.addEventListener('popstate', () => navigate(window.location.pathname || '/search'));
init();
