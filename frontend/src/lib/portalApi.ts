import axios from 'axios';

/**
 * Customer-portal API client.
 * Deliberately separate from the staff client in api.ts: it uses its own token
 * ('portalToken') and never sends or clears the staff session.
 */
const portal = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  headers: { 'Content-Type': 'application/json' },
});

const TOKEN_KEY = 'portalToken';
export const getPortalToken = () => localStorage.getItem(TOKEN_KEY);
export const setPortalToken = (t: string) => localStorage.setItem(TOKEN_KEY, t);
export const clearPortalToken = () => localStorage.removeItem(TOKEN_KEY);

portal.interceptors.request.use((config) => {
  const t = getPortalToken();
  if (t && config.headers) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

portal.interceptors.response.use(
  (r) => r,
  (error) => {
    const path = window.location.pathname;
    const onPublic = /\/portal\/(login|register|forgot-password|reset-password)/.test(path);
    if (error.response?.status === 401 && getPortalToken() && !onPublic) {
      clearPortalToken();
      window.location.href = '/portal/login';
    }
    return Promise.reject(error);
  }
);

export const apiError = (e: any, fallback = 'Something went wrong. Please try again.'): string =>
  e?.response?.data?.error || e?.message || fallback;

export interface PortalContact { id?: string; name: string; designation?: string | null; mobile?: string | null; email?: string | null; isPrimary?: boolean }
export interface PortalMe {
  customer: {
    id: string; name: string; customerCode: string | null; address: string | null; city: string | null; district: string | null;
    state: string | null; country: string | null; postalCode: string | null; gstNumber: string | null; panNumber: string | null;
    contacts: PortalContact[]; turnovers: { year: string; amount: string; currency: string }[];
  };
  loginId: string;
  profileCompleted?: boolean;
  account?: { createdAt: string; lastLogin: string | null } | null;
  config: { gstRate: number; showPrices: boolean; billFrom: { name: string; address: string; gstin: string } };
}
export interface PortalItem { id: string; itemCode: string; productName: string | null; description: string; unit: string | null; currency: string; standardPrice?: number | null }
export interface PortalOrder {
  id: string; orderNumber: string; customerPoNumber: string | null; orderDate: string; deliveryDate: string | null; currency: string;
  totalAmount: string; status: string; approvalStatus: string; deliveryTerms: string | null;
  items: { partCode: string | null; description: string; quantity: string; unitPrice: string; lineTotal: string; deliveryDate: string | null }[];
}

export const portalApi = {
  register: async (data: unknown) => (await portal.post('/v1/portal/register', data)).data,
  completeRegistration: async (data: unknown) => (await portal.put('/v1/portal/registration', data)).data,
  login: async (data: { loginId: string; password: string }) => (await portal.post('/v1/portal/login', data)).data,
  forgot: async (loginId: string) => (await portal.post('/v1/portal/forgot-password', { loginId })).data,
  reset: async (token: string, password: string) => (await portal.post('/v1/portal/reset-password', { token, password })).data,
  me: async (): Promise<PortalMe> => (await portal.get('/v1/portal/me')).data.data,
  items: async (search: string): Promise<PortalItem[]> => (await portal.get('/v1/portal/items', { params: { search } })).data.data,
  changePassword: async (data: { currentPassword: string; newPassword: string }) => (await portal.post('/v1/portal/change-password', data)).data,
  orders: async (): Promise<PortalOrder[]> => (await portal.get('/v1/portal/orders')).data.data,
  createOrder: async (data: unknown) => (await portal.post('/v1/portal/orders', data)).data.data,
  quotationRequests: async () => (await portal.get('/v1/portal/quotation-requests')).data.data as any[],
  createQuotationRequest: async (data: unknown) => (await portal.post('/v1/portal/quotation-requests', data)).data.data,
};
