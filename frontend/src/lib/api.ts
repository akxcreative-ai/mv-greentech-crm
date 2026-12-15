import axios from 'axios';
import type {
  ApiResponse,
  PaginatedResponse,
  User,
  Lead,
  LeadActivity,
  Customer,
  Contact,
  Item,
  Quotation,
  Order,
  FollowUp,
  CustomerVisit,
  SalesTarget,
  Notification,
  Setting,
  DashboardStats,
} from './types';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !window.location.pathname.includes('/login')) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;

export const authApi = {
  login: async (credentials: { email: string; password: string }): Promise<ApiResponse<{ token: string; user: User }>> => {
    const res = await api.post('/v1/auth/login', credentials);
    return res.data;
  },
  me: async (): Promise<ApiResponse<User>> => {
    const res = await api.get('/v1/auth/me');
    return res.data;
  },
  updateProfile: async (data: Partial<User>): Promise<ApiResponse<User>> => {
    const res = await api.put('/v1/auth/profile', data);
    return res.data;
  },
  changePassword: async (data: { currentPassword: string; newPassword: string }): Promise<ApiResponse<void>> => {
    const res = await api.put('/v1/auth/change-password', data);
    return res.data;
  },
};

export const leadsApi = {
  list: async (params?: Record<string, unknown>): Promise<PaginatedResponse<Lead>> => {
    const res = await api.get('/v1/leads', { params });
    return res.data;
  },
  get: async (id: string): Promise<ApiResponse<Lead>> => {
    const res = await api.get(`/v1/leads/${id}`);
    return res.data;
  },
  create: async (data: Partial<Lead>): Promise<ApiResponse<Lead>> => {
    const res = await api.post('/v1/leads', data);
    return res.data;
  },
  update: async (id: string, data: Partial<Lead>): Promise<ApiResponse<Lead>> => {
    const res = await api.put(`/v1/leads/${id}`, data);
    return res.data;
  },
  archive: async (id: string): Promise<ApiResponse<Lead>> => {
    const res = await api.put(`/v1/leads/${id}/archive`);
    return res.data;
  },
  delete: async (id: string): Promise<ApiResponse<void>> => {
    const res = await api.delete(`/v1/leads/${id}`);
    return res.data;
  },
  assign: async (id: string, data: { userId: string; notes?: string }): Promise<ApiResponse<Lead>> => {
    const res = await api.put(`/v1/leads/${id}/assign`, data);
    return res.data;
  },
  getActivities: async (id: string): Promise<ApiResponse<LeadActivity[]>> => {
    const res = await api.get(`/v1/leads/${id}/activities`);
    return res.data;
  },
  addActivity: async (id: string, data: { type: string; description: string; metadata?: Record<string, unknown> }): Promise<ApiResponse<LeadActivity>> => {
    const res = await api.post(`/v1/leads/${id}/activities`, data);
    return res.data;
  },
  exportCsv: async (params?: Record<string, unknown>): Promise<Blob> => {
    const res = await api.get('/v1/leads/export/csv', { params, responseType: 'blob' });
    return res.data;
  },
  convertToCustomer: async (id: string, data?: { status?: string }): Promise<ApiResponse<{ customer: Customer; lead: Lead }>> => {
    const res = await api.post(`/v1/leads/${id}/convert-to-customer`, data);
    return res.data;
  },
  approve: async (id: string, data: { action: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED'; remarks?: string }): Promise<ApiResponse<Lead>> => {
    const res = await api.put(`/v1/leads/${id}/approval`, data);
    return res.data;
  },
};

export const customersApi = {
  list: async (params?: Record<string, unknown>): Promise<PaginatedResponse<Customer>> => {
    const res = await api.get('/v1/customers', { params });
    return res.data;
  },
  get: async (id: string): Promise<ApiResponse<Customer>> => {
    const res = await api.get(`/v1/customers/${id}`);
    return res.data;
  },
  create: async (data: Partial<Customer>): Promise<ApiResponse<Customer>> => {
    const res = await api.post('/v1/customers', data);
    return res.data;
  },
  update: async (id: string, data: Partial<Customer>): Promise<ApiResponse<Customer>> => {
    const res = await api.put(`/v1/customers/${id}`, data);
    return res.data;
  },
  delete: async (id: string): Promise<ApiResponse<void>> => {
    const res = await api.delete(`/v1/customers/${id}`);
    return res.data;
  },
  addContact: async (customerId: string, data: Partial<Contact>): Promise<ApiResponse<Contact>> => {
    const res = await api.post(`/v1/customers/${customerId}/contacts`, data);
    return res.data;
  },
  updateContact: async (customerId: string, contactId: string, data: Partial<Contact>): Promise<ApiResponse<Contact>> => {
    const res = await api.put(`/v1/customers/${customerId}/contacts/${contactId}`, data);
    return res.data;
  },
  deleteContact: async (customerId: string, contactId: string): Promise<ApiResponse<void>> => {
    const res = await api.delete(`/v1/customers/${customerId}/contacts/${contactId}`);
    return res.data;
  },
};

export const itemsApi = {
  list: async (params?: Record<string, unknown>): Promise<PaginatedResponse<Item>> => {
    const res = await api.get('/v1/items', { params });
    return res.data;
  },
  get: async (id: string): Promise<ApiResponse<Item>> => {
    const res = await api.get(`/v1/items/${id}`);
    return res.data;
  },
  create: async (data: Partial<Item>): Promise<ApiResponse<Item>> => {
    const res = await api.post('/v1/items', data);
    return res.data;
  },
  update: async (id: string, data: Partial<Item>): Promise<ApiResponse<Item>> => {
    const res = await api.put(`/v1/items/${id}`, data);
    return res.data;
  },
  delete: async (id: string): Promise<ApiResponse<void>> => {
    const res = await api.delete(`/v1/items/${id}`);
    return res.data;
  },
  importItems: async (items: any[]): Promise<ApiResponse<{ total: number; imported: number; skipped: number; errors: string[] }>> => {
    const res = await api.post('/v1/items/import', { items });
    return res.data;
  },
  importCsv: async (file: File): Promise<ApiResponse<any>> => {
    // Read text from file and parse as CSV, then send to /v1/items/import
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      throw new Error('CSV file is empty or missing headers');
    }
    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
    
    // Header index finder
    const getIndex = (names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));
    const codeIdx = getIndex(['item code', 'itemcode', 'code', 'part']);
    const descIdx = getIndex(['description', 'desc', 'name']);
    const unitIdx = getIndex(['unit', 'uom']);
    const costIdx = getIndex(['cost', 'standard cost']);
    const priceIdx = getIndex(['price', 'standard price', 'rate']);
    const stockIdx = getIndex(['stock', 'quantity', 'qty']);
    const leadIdx = getIndex(['lead time', 'lead']);
    const supIdx = getIndex(['supplier', 'vendor']);

    const items = lines.slice(1).map((line) => {
      // Basic CSV field parser handling quotes
      const values: string[] = [];
      let inQuote = false;
      let cur = '';
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') {
          inQuote = !inQuote;
        } else if (c === ',' && !inQuote) {
          values.push(cur.trim().replace(/^"|"$/g, ''));
          cur = '';
        } else {
          cur += c;
        }
      }
      values.push(cur.trim().replace(/^"|"$/g, ''));

      return {
        itemCode: codeIdx >= 0 ? values[codeIdx] : values[0],
        description: descIdx >= 0 ? values[descIdx] : values[1],
        unit: unitIdx >= 0 ? values[unitIdx] : 'PCS',
        standardCost: costIdx >= 0 ? parseFloat(values[costIdx]) || 0 : 0,
        standardPrice: priceIdx >= 0 ? parseFloat(values[priceIdx]) || 0 : 0,
        currentStock: stockIdx >= 0 ? parseInt(values[stockIdx], 10) || 0 : 0,
        leadTimeDays: leadIdx >= 0 ? parseInt(values[leadIdx], 10) || 7 : 7,
        supplierCode: supIdx >= 0 ? values[supIdx] : '',
        currency: 'INR',
        status: 'ACTIVE',
      };
    });

    const res = await api.post('/v1/items/import', { items });
    return res.data;
  },
};

export const quotationsApi = {
  list: async (params?: Record<string, unknown>): Promise<PaginatedResponse<Quotation>> => {
    const res = await api.get('/v1/quotations', { params });
    return res.data;
  },
  get: async (id: string): Promise<ApiResponse<Quotation>> => {
    const res = await api.get(`/v1/quotations/${id}`);
    return res.data;
  },
  create: async (data: Partial<Quotation>): Promise<ApiResponse<Quotation>> => {
    const res = await api.post('/v1/quotations', data);
    return res.data;
  },
  update: async (id: string, data: Partial<Quotation>): Promise<ApiResponse<Quotation>> => {
    const res = await api.put(`/v1/quotations/${id}`, data);
    return res.data;
  },
  updateStatus: async (id: string, status: string, lostReason?: string): Promise<ApiResponse<Quotation>> => {
    const res = await api.put(`/v1/quotations/${id}/status`, { status, lostReason });
    return res.data;
  },
  downloadPdf: async (id: string): Promise<Blob> => {
    const res = await api.get(`/v1/quotations/${id}/pdf`, { responseType: 'blob' });
    return res.data;
  },
  sendEmail: async (
    id: string,
    data: {
      recipientEmail?: string;
      customSubject?: string;
      customMessage?: string;
      cc?: string;
    }
  ): Promise<ApiResponse<{ message: string }>> => {
    const res = await api.post(`/v1/quotations/${id}/send-email`, data);
    return res.data;
  },
  approve: async (id: string, data: { action: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED'; remarks?: string }): Promise<ApiResponse<Quotation>> => {
    const res = await api.put(`/v1/quotations/${id}/approval`, data);
    return res.data;
  },
  customerAccept: async (
    id: string,
    data: {
      customerPoNumber?: string;
      deliveryDate?: string;
      packingInstructions?: string;
      specialInstructions?: string;
      acceptanceProofUrl?: string;
      notes?: string;
    }
  ): Promise<ApiResponse<Order>> => {
    const res = await api.post(`/v1/quotations/${id}/customer-accept`, data);
    return res.data;
  },
  convertToOrder: async (id: string, data?: Record<string, unknown>): Promise<ApiResponse<Order>> => {
    const res = await api.post(`/v1/quotations/${id}/convert-to-order`, data);
    return res.data;
  },
};

export const ordersApi = {
  list: async (params?: Record<string, unknown>): Promise<PaginatedResponse<Order>> => {
    const res = await api.get('/v1/orders', { params });
    return res.data;
  },
  get: async (id: string): Promise<ApiResponse<Order>> => {
    const res = await api.get(`/v1/orders/${id}`);
    return res.data;
  },
  create: async (data: Partial<Order>): Promise<ApiResponse<Order>> => {
    const res = await api.post('/v1/orders', data);
    return res.data;
  },
  updateStatus: async (id: string, status: string): Promise<ApiResponse<Order>> => {
    const res = await api.put(`/v1/orders/${id}/status`, { status });
    return res.data;
  },
  approve: async (id: string, data: { action: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED'; remarks?: string }): Promise<ApiResponse<Order>> => {
    const res = await api.put(`/v1/orders/${id}/approval`, data);
    return res.data;
  },
  delete: async (id: string): Promise<ApiResponse<{ message: string }>> => {
    const res = await api.delete(`/v1/orders/${id}`);
    return res.data;
  },
};

export const followUpsApi = {
  list: async (params?: Record<string, unknown>): Promise<PaginatedResponse<FollowUp>> => {
    const res = await api.get('/v1/follow-ups', { params });
    return res.data;
  },
  get: async (id: string): Promise<ApiResponse<FollowUp>> => {
    const res = await api.get(`/v1/follow-ups/${id}`);
    return res.data;
  },
  create: async (data: Partial<FollowUp>): Promise<ApiResponse<FollowUp>> => {
    const res = await api.post('/v1/follow-ups', data);
    return res.data;
  },
  update: async (id: string, data: Partial<FollowUp>): Promise<ApiResponse<FollowUp>> => {
    const res = await api.put(`/v1/follow-ups/${id}`, data);
    return res.data;
  },
  markComplete: async (id: string, notes?: string, nextAction?: string): Promise<ApiResponse<FollowUp>> => {
    const res = await api.put(`/v1/follow-ups/${id}/complete`, { notes, nextAction });
    return res.data;
  },
  delete: async (id: string): Promise<ApiResponse<void>> => {
    const res = await api.delete(`/v1/follow-ups/${id}`);
    return res.data;
  },
};

export const visitsApi = {
  list: async (params?: Record<string, unknown>): Promise<PaginatedResponse<CustomerVisit>> => {
    const res = await api.get('/v1/visits', { params });
    return res.data;
  },
  get: async (id: string): Promise<ApiResponse<CustomerVisit>> => {
    const res = await api.get(`/v1/visits/${id}`);
    return res.data;
  },
  create: async (data: Partial<CustomerVisit>): Promise<ApiResponse<CustomerVisit>> => {
    const res = await api.post('/v1/visits', data);
    return res.data;
  },
  update: async (id: string, data: Partial<CustomerVisit>): Promise<ApiResponse<CustomerVisit>> => {
    const res = await api.put(`/v1/visits/${id}`, data);
    return res.data;
  },
  delete: async (id: string): Promise<ApiResponse<void>> => {
    const res = await api.delete(`/v1/visits/${id}`);
    return res.data;
  },
};

export const targetsApi = {
  list: async (params?: Record<string, unknown>): Promise<ApiResponse<SalesTarget[]>> => {
    const res = await api.get('/v1/targets', { params });
    return res.data;
  },
  getByUser: async (userId: string, year: number): Promise<ApiResponse<SalesTarget[]>> => {
    const res = await api.get(`/v1/targets/user/${userId}`, { params: { year } });
    return res.data;
  },
  setTarget: async (data: { userId: string; month: number; year: number; targetAmount: number; currency?: string }): Promise<ApiResponse<SalesTarget>> => {
    const res = await api.post('/v1/targets', data);
    return res.data;
  },
};

export const dashboardApi = {
  getStats: async (params?: Record<string, unknown>): Promise<ApiResponse<DashboardStats>> => {
    const res = await api.get('/v1/dashboard/stats', { params });
    return res.data;
  },
};

export const usersApi = {
  list: async (params?: Record<string, unknown>): Promise<PaginatedResponse<User>> => {
    const res = await api.get('/v1/users', { params });
    return res.data;
  },
  get: async (id: string): Promise<ApiResponse<User>> => {
    const res = await api.get(`/v1/users/${id}`);
    return res.data;
  },
  create: async (data: Partial<User> & { password?: string }): Promise<ApiResponse<User>> => {
    const res = await api.post('/v1/users', data);
    return res.data;
  },
  update: async (id: string, data: Partial<User>): Promise<ApiResponse<User>> => {
    const res = await api.put(`/v1/users/${id}`, data);
    return res.data;
  },
  toggleStatus: async (id: string): Promise<ApiResponse<User>> => {
    const res = await api.put(`/v1/users/${id}/toggle-status`);
    return res.data;
  },
  delete: async (id: string): Promise<ApiResponse<{ message: string }>> => {
    const res = await api.delete(`/v1/users/${id}`);
    return res.data;
  },
  sendAccountEmail: async (
    id: string,
    data?: { newPassword?: string }
  ): Promise<ApiResponse<{ message: string; emailSent?: boolean }> & { emailSent?: boolean }> => {
    const res = await api.post(`/v1/users/${id}/send-email`, data || {});
    return res.data;
  },
};

export const notificationsApi = {
  list: async (): Promise<ApiResponse<Notification[]>> => {
    const res = await api.get('/v1/notifications');
    return res.data;
  },
  markRead: async (id: string): Promise<ApiResponse<void>> => {
    const res = await api.put(`/v1/notifications/${id}/read`);
    return res.data;
  },
  markAllRead: async (): Promise<ApiResponse<void>> => {
    const res = await api.put('/v1/notifications/mark-all-read');
    return res.data;
  },
};

export const settingsApi = {
  getAll: async (): Promise<ApiResponse<Setting[]>> => {
    const res = await api.get('/v1/settings');
    return res.data;
  },
  getByKey: async (key: string): Promise<ApiResponse<Setting>> => {
    const res = await api.get(`/v1/settings/${key}`);
    return res.data;
  },
  testEmail: async (recipientEmail?: string): Promise<ApiResponse<{ message: string }>> => {
    try {
      const res = await axios.post('/api/email-relay', {
        to: recipientEmail,
        subject: 'MV GREENTECH CRM - Test Email Verification',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
            <div style="text-align: center; border-bottom: 2px solid #0f4c3a; padding-bottom: 16px; margin-bottom: 20px;">
              <h2 style="color: #0f4c3a; margin: 0;">MV GREENTECH PVT LTD</h2>
              <p style="color: #64748b; font-size: 13px; margin: 4px 0 0 0;">Industrial Sensors & Automation ERP</p>
            </div>
            <p style="font-size: 15px; color: #1e293b;">Hello,</p>
            <p style="font-size: 14px; color: #334155; line-height: 1.6;">
              This is a test email sent directly from your <strong>MV GREENTECH CRM</strong> via official GoDaddy SMTP: <strong>sales@mvgreentechcrm.in</strong>.
            </p>
            <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; padding: 14px; margin: 20px 0;">
              <p style="margin: 0; color: #065f46; font-size: 13px; font-weight: bold;">✔ Status: SMTP Connection Active &amp; Verified</p>
              <p style="margin: 4px 0 0 0; color: #047857; font-size: 12px;">Sent on: ${new Date().toLocaleString('en-IN')}</p>
            </div>
            <p style="font-size: 12px; color: #94a3b8; text-align: center; margin-top: 24px; border-top: 1px solid #f1f5f9; padding-top: 12px;">
              MV GREENTECH PVT LTD • All Rights Reserved
            </p>
          </div>
        `,
      });
      return res.data;
    } catch {
      const fallback = await api.post('/v1/settings/test-email', { recipientEmail });
      return fallback.data;
    }
  },
  update: async (key: string, value: Record<string, unknown> | string | number | boolean): Promise<ApiResponse<Setting>> => {
    const res = await api.put(`/v1/settings/${key}`, { value });
    return res.data;
  },
};

export const locationsApi = {
  getAll: async (): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/locations/all');
    return res.data;
  },
  getCountries: async (): Promise<ApiResponse<Array<{ code: string; name: string; phoneCode: string; currency: string }>>> => {
    const res = await api.get('/v1/locations/countries');
    return res.data;
  },
  getStates: async (countryCode: string): Promise<ApiResponse<Array<{ code: string; name: string; cityCount: number }>>> => {
    const res = await api.get('/v1/locations/states', { params: { countryCode } });
    return res.data;
  },
  getCities: async (countryCode: string, stateCode: string): Promise<ApiResponse<string[]>> => {
    const res = await api.get('/v1/locations/cities', { params: { countryCode, stateCode } });
    return res.data;
  },
};

export const otpApi = {
  getPolicy: async (): Promise<ApiResponse<any>> => {
    const res = await api.get('/v1/auth/policy');
    return res.data;
  },
  sendOtp: async (data: { identifier: string; purpose?: string; channel?: 'EMAIL' | 'SMS' }): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/auth/send-otp', data);
    return res.data;
  },
  verifyOtpLogin: async (data: { identifier: string; otp: string }): Promise<ApiResponse<{ token: string; user: User }>> => {
    const res = await api.post('/v1/auth/verify-otp-login', data);
    return res.data;
  },
  resetPassword: async (data: { identifier: string; otp: string; newPassword: string }): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/auth/reset-password-otp', data);
    return res.data;
  },
};

export const auditLogsApi = {
  list: async (params?: Record<string, unknown>): Promise<PaginatedResponse<any>> => {
    const res = await api.get('/v1/audit-logs', { params });
    return res.data;
  },
};

export const trackingApi = {
  ping: async (data: {
    latitude: number;
    longitude: number;
    accuracy?: number | null;
    heading?: number | null;
    speed?: number | null;
    battery?: number | null;
    address?: string | null;
    isTrackingActive?: boolean;
  }): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/tracking/ping', data);
    return res.data;
  },

  toggle: async (active: boolean): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/tracking/toggle', { active });
    return res.data;
  },

  getLive: async (): Promise<ApiResponse<import('./types').LiveTrackUser[]>> => {
    const res = await api.get('/v1/tracking/live');
    return res.data;
  },

  getHistory: async (
    userId: string,
    date?: string
  ): Promise<ApiResponse<import('./types').UserLocationPoint[]>> => {
    const res = await api.get(`/v1/tracking/history/${userId}`, {
      params: { date },
    });
    return res.data;
  },
};


export const trainingApi = {
  list: async (): Promise<ApiResponse<import('./types').TrainingMaterial[]>> => {
    const res = await api.get('/v1/training/materials');
    return res.data;
  },

  upload: async (formData: FormData): Promise<ApiResponse<import('./types').TrainingMaterial>> => {
    const res = await api.post('/v1/training/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return res.data;
  },

  updateAccess: async (
    id: string,
    data: {
      title?: string;
      description?: string;
      category?: string;
      isAllAccess: boolean;
      allowedUserIds?: string[];
    }
  ): Promise<ApiResponse<import('./types').TrainingMaterial>> => {
    const res = await api.put(`/v1/training/materials/${id}/access`, data);
    return res.data;
  },

  delete: async (id: string): Promise<ApiResponse<any>> => {
    const res = await api.delete(`/v1/training/materials/${id}`);
    return res.data;
  },

  getViews: async (id: string): Promise<ApiResponse<import('./types').TrainingViewLog[]>> => {
    const res = await api.get(`/v1/training/materials/${id}/views`);
    return res.data;
  },

  fetchStreamBlob: async (id: string): Promise<Blob> => {
    const token = localStorage.getItem('crm_token');
    const response = await fetch(`/v1/training/materials/${id}/stream`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!response.ok) {
      throw new Error(`Failed to load document: ${response.statusText}`);
    }
    return response.blob();
  },
};

export const erpApi = {
  getDashboard: async (): Promise<ApiResponse<any>> => {
    const res = await api.get('/v1/erp/dashboard');
    return res.data;
  },
  // Inventory & BOM
  listInventory: async (params?: Record<string, unknown>): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/erp/inventory', { params });
    return res.data;
  },
  adjustStock: async (data: {
    itemId: string;
    type: 'OPENING' | 'ADJUSTMENT';
    quantity: number;
    minStockLevel?: number;
    remarks?: string;
  }): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/erp/inventory/adjust', data);
    return res.data;
  },
  getInventoryTransactions: async (itemId: string): Promise<ApiResponse<any>> => {
    const res = await api.get(`/v1/erp/inventory/${itemId}/transactions`);
    return res.data;
  },
  listBom: async (finishedItemId?: string): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/erp/bom', { params: finishedItemId ? { finishedItemId } : undefined });
    return res.data;
  },
  saveBomLine: async (data: {
    finishedItemId: string;
    componentItemId: string;
    requiredQty: number;
    unit?: string;
    wastagePercent?: number;
    version?: string;
  }): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/erp/bom', data);
    return res.data;
  },
  deleteBomLine: async (id: string): Promise<ApiResponse<void>> => {
    const res = await api.delete(`/v1/erp/bom/${id}`);
    return res.data;
  },
  calculateBom: async (finishedItemId: string, quantity: number): Promise<ApiResponse<any[]>> => {
    const res = await api.post('/v1/erp/bom/calculate', { finishedItemId, quantity });
    return res.data;
  },
  // Vendors, PR, PO, GRN
  listVendors: async (search?: string): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/erp/vendors', { params: search ? { search } : undefined });
    return res.data;
  },
  createVendor: async (data: Record<string, unknown>): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/erp/vendors', data);
    return res.data;
  },
  updateVendor: async (id: string, data: Record<string, unknown>): Promise<ApiResponse<any>> => {
    const res = await api.put(`/v1/erp/vendors/${id}`, data);
    return res.data;
  },
  listDeficiencies: async (): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/erp/purchase-requests/deficiencies');
    return res.data;
  },
  listPurchaseRequests: async (status?: string): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/erp/purchase-requests', { params: status ? { status } : undefined });
    return res.data;
  },
  createPurchaseRequest: async (data: Record<string, unknown>): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/erp/purchase-requests', data);
    return res.data;
  },
  approvePurchaseRequest: async (id: string, data: { action: string; remarks?: string }): Promise<ApiResponse<any>> => {
    const res = await api.put(`/v1/erp/purchase-requests/${id}/approval`, data);
    return res.data;
  },
  listPurchaseOrders: async (): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/erp/purchase-orders');
    return res.data;
  },
  createPurchaseOrder: async (data: Record<string, unknown>): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/erp/purchase-orders', data);
    return res.data;
  },
  downloadPoPdf: async (id: string): Promise<Blob> => {
    const res = await api.get(`/v1/erp/purchase-orders/${id}/pdf`, { responseType: 'blob' });
    return res.data;
  },
  listGrns: async (): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/erp/grns');
    return res.data;
  },
  createGrn: async (data: Record<string, unknown>): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/erp/grns', data);
    return res.data;
  },
  // Production & Quality
  listProductionOrders: async (status?: string): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/erp/production', { params: status ? { status } : undefined });
    return res.data;
  },
  issueProductionMaterials: async (id: string): Promise<ApiResponse<any>> => {
    const res = await api.post(`/v1/erp/production/${id}/issue-materials`);
    return res.data;
  },
  updateProductionStatus: async (id: string, data: Record<string, unknown>): Promise<ApiResponse<any>> => {
    const res = await api.put(`/v1/erp/production/${id}/status`, data);
    return res.data;
  },
  listQuality: async (): Promise<ApiResponse<{ inspections: any[]; pendingQueue: any[] }>> => {
    const res = await api.get('/v1/erp/quality');
    return res.data;
  },
  submitQualityInspection: async (data: Record<string, unknown>): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/erp/quality', data);
    return res.data;
  },
  // Dispatch & Delivery
  listReadyToDispatchOrders: async (): Promise<ApiResponse<Order[]>> => {
    const res = await api.get('/v1/erp/dispatches/ready-orders');
    return res.data;
  },
  listDispatches: async (): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/erp/dispatches');
    return res.data;
  },
  createDispatch: async (data: Record<string, unknown>): Promise<ApiResponse<any>> => {
    const res = await api.post('/v1/erp/dispatches', data);
    return res.data;
  },
  confirmDelivery: async (dispatchId: string, data: Record<string, unknown>): Promise<ApiResponse<any>> => {
    const res = await api.post(`/v1/erp/dispatches/${dispatchId}/deliver`, data);
    return res.data;
  },
  downloadGrnPdf: async (id: string): Promise<Blob> => {
    const res = await api.get(`/v1/erp/grns/${id}/pdf`, { responseType: 'blob' });
    return res.data;
  },
  downloadDispatchPdf: async (id: string): Promise<Blob> => {
    const res = await api.get(`/v1/erp/dispatches/${id}/pdf`, { responseType: 'blob' });
    return res.data;
  },
  // Reports
  getReport: async (reportType: string, params?: Record<string, unknown>): Promise<ApiResponse<any[]>> => {
    const res = await api.get(`/v1/erp/reports/${reportType}`, { params });
    return res.data;
  },
  exportReportCsv: async (reportType: string, params?: Record<string, unknown>): Promise<Blob> => {
    const res = await api.get(`/v1/erp/reports/${reportType}`, {
      params: { ...params, format: 'csv' },
      responseType: 'blob',
    });
    return res.data;
  },
  exportReportPdf: async (reportType: string, params?: Record<string, unknown>): Promise<Blob> => {
    const res = await api.get(`/v1/erp/reports/${reportType}`, {
      params: { ...params, format: 'pdf' },
      responseType: 'blob',
    });
    return res.data;
  },
};

export const paymentsApi = {
  getDashboard: async (): Promise<ApiResponse<any>> => {
    const res = await api.get('/v1/payments/dashboard');
    return res.data;
  },
  getReferenceData: async (): Promise<ApiResponse<{ vendors: any[]; directors: any[]; purchaseOrders: any[]; salesOrders: any[] }>> => {
    const res = await api.get('/v1/payments/reference-data');
    return res.data;
  },
  listRequests: async (params?: Record<string, unknown>): Promise<PaginatedResponse<any>> => {
    const res = await api.get('/v1/payments/requests', { params });
    return res.data;
  },
  exportCsv: async (params?: Record<string, unknown>): Promise<Blob> => {
    const res = await api.get('/v1/payments/requests/export/csv', { params, responseType: 'blob' });
    return res.data;
  },
  createRequest: async (data: Record<string, unknown>): Promise<ApiResponse<any> & { message?: string }> => {
    const res = await api.post('/v1/payments/requests', data);
    return res.data;
  },
  updateRequest: async (id: string, data: Record<string, unknown>): Promise<ApiResponse<any> & { message?: string }> => {
    const res = await api.put(`/v1/payments/requests/${id}`, data);
    return res.data;
  },
  decideRequest: async (
    id: string,
    data: { action: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED'; remarks?: string; directorDocUrl?: string; directorDocName?: string }
  ): Promise<ApiResponse<any> & { message?: string }> => {
    const res = await api.put(`/v1/payments/requests/${id}/decision`, data);
    return res.data;
  },
  markPaid: async (
    id: string,
    data: { utrNumber: string; paidAt?: string; paymentReceiptUrl?: string; paymentReceiptName?: string; accountantRemarks?: string }
  ): Promise<ApiResponse<any> & { message?: string }> => {
    const res = await api.put(`/v1/payments/requests/${id}/mark-paid`, data);
    return res.data;
  },
  deleteRequest: async (id: string): Promise<ApiResponse<{ message?: string }> & { message?: string }> => {
    const res = await api.delete(`/v1/payments/requests/${id}`);
    return res.data;
  },
  listCustomerReceipts: async (params?: Record<string, unknown>): Promise<ApiResponse<any[]>> => {
    const res = await api.get('/v1/payments/customer-receipts', { params });
    return res.data;
  },
  createCustomerReceipt: async (data: Record<string, unknown>): Promise<ApiResponse<any> & { message?: string }> => {
    const res = await api.post('/v1/payments/customer-receipts', data);
    return res.data;
  },
  verifyCustomerReceipt: async (
    id: string,
    data: { action: 'VERIFIED' | 'REJECTED'; remarks?: string }
  ): Promise<ApiResponse<any> & { message?: string }> => {
    const res = await api.put(`/v1/payments/customer-receipts/${id}/verify`, data);
    return res.data;
  },
};
