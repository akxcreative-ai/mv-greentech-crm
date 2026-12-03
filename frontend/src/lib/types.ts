export type Role =
  | 'DIRECTOR'
  | 'SALES_HEAD'
  | 'SALESPERSON'
  | 'ADMINISTRATOR'
  | 'CUSTOMER_SUPPORT'
  | 'PURCHASE_STORES'
  | 'PRODUCTION'
  | 'QUALITY'
  | 'DISPATCH'
  | 'ACCOUNTANT';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  role: Role;
  isActive: boolean;
  lastLogin?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type LeadStatus = 'GENERAL' | 'MARKET' | 'QUOTE_SUBMITTED' | 'WON' | 'LOST';

export interface Lead {
  id: string;
  leadNumber: string;
  loginDate: string;
  customerVisitDate?: string | null;
  firstOrderDate?: string | null;
  customerId?: string | null;
  customerName: string;
  contactPerson?: string | null;
  designation?: string | null;
  mobile?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
  industry?: string | null;
  manufacturerOrTrader?: string | null;
  productsManufactured?: string | null;
  productsRequired?: string | null;
  partType?: string | null;
  requirementType?: string | null;
  annualQuantity?: string | null;
  competitors?: string | null;
  enquiryValue?: number | string | null;
  currency: string;
  accountOwnerId?: string | null;
  createdById?: string | null;
  updatedById?: string | null;
  accountOwner?: User | null;
  customer?: Customer | null;
  status: LeadStatus;
  nextAction?: string | null;
  nextFollowUpDate?: string | null;
  remarks?: string | null;
  isArchived: boolean;
  approvalStatus?: ApprovalStatus;
  approvedById?: string | null;
  approvedAt?: string | null;
  approvalRemarks?: string | null;
  createdAt: string;
  updatedAt: string;
  activities?: LeadActivity[];
  followUps?: FollowUp[];
  quotations?: Quotation[];
}

export interface LeadActivity {
  id: string;
  leadId: string;
  userId: string;
  type: string;
  description: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  user?: User;
}

export interface Customer {
  id: string;
  customerCode?: string | null;
  name: string;
  industry?: string | null;
  customerType?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
  gstNumber?: string | null;
  website?: string | null;
  notes?: string | null;
  accountOwnerId?: string | null;
  totalConfirmedSales?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  contacts?: Contact[];
  leads?: Lead[];
  quotations?: Quotation[];
  orders?: Order[];
}

export interface Contact {
  id: string;
  customerId: string;
  name: string;
  designation?: string | null;
  mobile?: string | null;
  email?: string | null;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ItemStatus = 'ACTIVE' | 'DISCONTINUED' | 'SUPERSEDED';

export interface Item {
  id: string;
  itemCode: string;
  description: string;
  category?: string | null;
  imageUrl?: string | null;
  unit?: string | null;
  standardCost?: number | string | null;
  standardPrice?: number | string | null;
  currency: string;
  ppq?: string | null;
  currentStock?: number | null;
  leadTimeDays?: number | null;
  supplierCode?: string | null;
  supplierCurrency?: string | null;
  supplierCost?: number | string | null;
  status: ItemStatus;
  createdAt: string;
  updatedAt: string;
}

export type QuotationStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'SENT' | 'NEGOTIATION' | 'APPROVED' | 'LOST' | 'EXPIRED' | 'CONVERTED';

export interface QuotationItem {
  id?: string;
  quotationId?: string;
  itemId?: string | null;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discount: number;
  taxRate: number;
  lineTotal: number;
  sortOrder?: number;
  item?: Item | null;
}

export interface Quotation {
  id: string;
  quotationNumber: string;
  revision: number;
  parentId?: string | null;
  customerId: string;
  leadId?: string | null;
  userId: string;
  quotationDate: string;
  validityDate: string;
  currency: string;
  subtotal: number | string;
  taxAmount: number | string;
  discountAmount: number | string;
  totalAmount: number | string;
  paymentTerms?: string | null;
  deliveryTerms?: string | null;
  notes?: string | null;
  specifications?: string | null;
  status: QuotationStatus;
  approvalStatus?: ApprovalStatus;
  approvalRemarks?: string | null;
  customerAcceptedAt?: string | null;
  customerPoNumber?: string | null;
  lostReason?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: Customer;
  lead?: Lead;
  user?: User;
  items?: QuotationItem[];
}

export type OrderStatus =
  | 'PENDING_APPROVAL'
  | 'CONFIRMED'
  | 'IN_PRODUCTION'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED';

export type ErpOrderStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'INVENTORY_CHECKED'
  | 'MATERIAL_PENDING'
  | 'IN_PRODUCTION'
  | 'QUALITY_PENDING'
  | 'READY_FOR_DISPATCH'
  | 'PARTIALLY_DISPATCHED'
  | 'DISPATCHED'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export interface OrderItem {
  id?: string;
  orderId?: string;
  itemId?: string | null;
  partCode?: string | null;
  description: string;
  quantity: number;
  dispatchedQty?: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
  item?: Item | null;
}

export interface Order {
  id: string;
  orderNumber: string;
  quotationId?: string | null;
  customerId: string;
  leadId?: string | null;
  customerPoNumber?: string | null;
  orderDate: string;
  deliveryDate?: string | null;
  currency: string;
  totalAmount: number | string;
  status: OrderStatus;
  erpStatus?: ErpOrderStatus;
  approvalStatus?: ApprovalStatus;
  approvalRemarks?: string | null;
  packingInstructions?: string | null;
  specialInstructions?: string | null;
  paymentTerms?: string | null;
  deliveryTerms?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: Customer;
  quotation?: Quotation;
  lead?: Lead;
  items?: OrderItem[];
  productionOrders?: any[];
  dispatches?: any[];
  purchaseRequests?: any[];
  _count?: { items?: number; productionOrders?: number; dispatches?: number };
}

export type FollowUpStatus = 'PENDING' | 'COMPLETED' | 'OVERDUE' | 'CANCELLED';

export interface FollowUp {
  id: string;
  leadId?: string | null;
  customerId?: string | null;
  userId: string;
  type: string;
  scheduledDate: string;
  completedDate?: string | null;
  status: FollowUpStatus;
  notes?: string | null;
  nextAction?: string | null;
  createdAt: string;
  updatedAt: string;
  lead?: Lead;
  user?: User;
}

export interface CustomerVisit {
  id: string;
  customerId?: string | null;
  leadId?: string | null;
  userId: string;
  visitDate: string;
  purpose?: string | null;
  notes?: string | null;
  outcome?: string | null;
  nextAction?: string | null;
  createdAt: string;
  updatedAt: string;
  user?: User;
}

export interface SalesTarget {
  id: string;
  userId: string;
  month: number;
  year: number;
  targetAmount: number | string;
  currency: string;
  createdAt: string;
  updatedAt: string;
  user?: User;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface Setting {
  id?: string;
  key: string;
  value: Record<string, unknown> | string | number | boolean;
  updatedAt?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface DashboardStats {
  totalLeads: number;
  activeOpportunities: number;
  totalEnquiryValue: number;
  wonOrderValue: number;
  todaysFollowUps: number;
  overdueFollowUps: number;
  monthlyTarget: number;
  achievementPercentage: number;
  monthlyPerformance: Array<{
    month: string;
    enquiryValue: number;
    orderValue: number;
    target: number;
  }>;
  leadsByStatus: Array<{
    status: LeadStatus;
    count: number;
    percentage: number;
  }>;
  teamPerformance: Array<{
    userId: string;
    name: string;
    role: string;
    leadsCount: number;
    wonValue: number;
    target: number;
    achievementRate: number;
  }>;
  upcomingFollowUps: FollowUp[];
  recentActivities: LeadActivity[];
}

export interface Column<T> {
  header: string;
  accessorKey?: keyof T | string;
  render?: (row: T, index: number) => React.ReactNode;
  className?: string;
  headerClassName?: string;
  sortable?: boolean;
}

export interface CountryMaster {
  code: string;
  name: string;
  phoneCode: string;
  currency: string;
  states?: StateMaster[];
}

export interface StateMaster {
  code: string;
  name: string;
  cities: string[];
}

export interface OtpPolicy {
  otpEnabled: boolean;
  requireOtpForLogin: boolean;
  channels: ('EMAIL' | 'SMS')[];
  expiryMinutes: number;
  cooldownSeconds: number;
  maxAttempts: number;
  hasSmtpConfigured: boolean;
  hasSmsConfigured: boolean;
}

export interface AuditLogItem {
  id: string;
  action: string;
  entity: string;
  entityId?: string | null;
  changes?: Record<string, unknown> | null;
  ipAddress?: string | null;
  createdAt: string;
  user?: {
    firstName: string;
    lastName: string;
    email: string;
    role: string;
  } | null;
}

export interface UserLocationPoint {
  id: string;
  userId: string;
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  battery?: number | null;
  address?: string | null;
  timestamp: string;
}

export interface LiveTrackUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  role: string;
  lastLogin?: string | null;
  lastLatitude?: number | null;
  lastLongitude?: number | null;
  lastHeading?: number | null;
  lastSpeed?: number | null;
  lastLocationAt?: string | null;
  isTrackingActive: boolean;
  customerVisits?: Array<{
    id: string;
    visitDate: string;
    purpose?: string | null;
    outcome?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  }>;
}

export interface TrainingMaterial {
  id: string;
  title: string;
  description?: string | null;
  category: string;
  fileName: string;
  fileType: 'PDF' | 'PPT' | 'IMAGE';
  fileSize?: number | null;
  mimeType: string;
  isAllAccess: boolean;
  isActive?: boolean;
  createdById?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy?: {
    id: string;
    firstName: string;
    lastName: string;
    role?: string;
  };
  accessList?: Array<{
    userId: string;
    user?: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
      role?: string;
    };
  }>;
  _count?: {
    viewLogs: number;
  };
}

export interface TrainingViewLog {
  id: string;
  trainingMaterialId: string;
  userId: string;
  viewedAt: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    role: string;
  };
}

export type PaymentCategory =
  | 'VENDOR_PO'
  | 'FREIGHT_LOGISTICS'
  | 'UTILITY_RENT'
  | 'SALARY_REIMBURSEMENT'
  | 'CUSTOMER_REFUND'
  | 'GENERAL_EXPENSE';

export type PaymentMode =
  | 'NEFT'
  | 'RTGS'
  | 'IMPS'
  | 'UPI'
  | 'CHEQUE'
  | 'CASH'
  | 'BANK_TRANSFER';

export type PaymentRequestStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REVISION_REQUESTED'
  | 'REJECTED'
  | 'PAID'
  | 'CANCELLED';

export interface PaymentRequest {
  id: string;
  requestNumber: string;
  category: PaymentCategory;
  payeeName: string;
  payeeBankDetails?: string | null;
  vendorId?: string | null;
  purchaseOrderId?: string | null;
  orderId?: string | null;
  amount: string | number;
  currency: string;
  paymentMode: PaymentMode;
  dueDate?: string | null;
  description: string;
  accountantRemarks?: string | null;
  supportingDocUrl?: string | null;
  supportingDocName?: string | null;
  status: PaymentRequestStatus;
  approvalStatus: ApprovalStatus;
  requestedById: string;
  targetDirectorId?: string | null;
  approvedById?: string | null;
  approvedAt?: string | null;
  directorRemarks?: string | null;
  directorDocUrl?: string | null;
  directorDocName?: string | null;
  utrNumber?: string | null;
  paidAt?: string | null;
  paymentReceiptUrl?: string | null;
  paymentReceiptName?: string | null;
  paidById?: string | null;
  createdAt: string;
  updatedAt: string;
  vendor?: { id: string; vendorCode: string; name: string; gstNumber?: string | null } | null;
  purchaseOrder?: { id: string; poNumber: string; totalAmount: string | number; currency: string; status: string } | null;
  order?: { id: string; orderNumber: string; customer?: { id: string; name: string } | null } | null;
  requestedBy?: { id: string; firstName: string; lastName: string; email: string; role: string } | null;
  targetDirector?: { id: string; firstName: string; lastName: string; email: string } | null;
  approvedBy?: { id: string; firstName: string; lastName: string; email: string } | null;
  paidBy?: { id: string; firstName: string; lastName: string; email: string } | null;
}

export interface CustomerPayment {
  id: string;
  receiptNumber: string;
  orderId: string;
  amount: string | number;
  currency: string;
  paymentMode: PaymentMode;
  utrNumber?: string | null;
  paymentDate: string;
  proofUrl?: string | null;
  proofName?: string | null;
  notes?: string | null;
  status: 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED';
  submittedById: string;
  verifiedById?: string | null;
  verifiedAt?: string | null;
  verifyRemarks?: string | null;
  createdAt: string;
  order?: {
    id: string;
    orderNumber: string;
    totalAmount: string | number;
    currency: string;
    customer?: { id: string; name: string };
  };
  submittedBy?: { id: string; firstName: string; lastName: string; role: string };
  verifiedBy?: { id: string; firstName: string; lastName: string };
}
