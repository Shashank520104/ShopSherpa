export const store = {
    user: null,
    organization: null,
    route: '/search',
    pinCode: '411038',
    searchQuery: '750 watt mixer grinder under 4000, delivered by Saturday',
    searchResult: null,
    compareIds: [],
    activeProduct: null,
    activeQuote: null,
    addresses: [],
    profiles: [],
    apps: [],
    orders: [],
    merchantData: null,
    merchantTab: 'tasks',
    feedsData: [],
    merchantProducts: [],
    merchantReturns: [],
    rfqs: [],
    selectedRfqComparison: null,
    approvals: [],
    purchaseOrders: [],
    businessTab: 'requests',
    opsTab: 'merchants',
    opsMerchants: [],
    opsJoins: [],
    opsAgents: [],
    opsAudit: [],
    loading: false,
    error: null,
    flash: null
};
export function formatINR(amount) {
    const num = Number(amount || 0);
    return '₹' + num.toLocaleString('en-IN', {
        minimumFractionDigits: num % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2
    });
}
export function esc(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
