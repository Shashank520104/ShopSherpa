export interface AppUser {
  id: string;
  name: string;
  email: string;
  roles: string[];
  spend_limit_paise: number;
}

export interface AppState {
  user: AppUser | null;
  organization: { id: string; name: string } | null;
  route: string;
  pinCode: string;
  searchQuery: string;
  searchResult: any;
  compareIds: string[];
  activeProduct: any;
  activeQuote: any;
  addresses: any[];
  profiles: any[];
  apps: any[];
  orders: any[];
  merchantData: any;
  merchantTab: string;
  feedsData: any[];
  merchantProducts: any[];
  merchantReturns: any[];
  rfqs: any[];
  selectedRfqComparison: any;
  approvals: any[];
  purchaseOrders: any[];
  businessTab: string;
  opsTab: string;
  opsMerchants: any[];
  opsJoins: any[];
  opsAgents: any[];
  opsAudit: any[];
  loading: boolean;
  error: string | null;
  flash: string | null;
}

export const store: AppState = {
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

export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  return '₹' + num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  });
}

export function esc(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
