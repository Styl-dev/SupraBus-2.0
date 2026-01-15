// Common types used across the application

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginationQuery {
  page?: number;
  limit?: number;
  sort?: string;
}

// Entity interfaces
export interface Bus {
  id: number;
  licensePlate: string;
  vinNumber: string;
  manufacturer: string;
  model: string;
  dateProduced: string | null;
  capacity: number;
  currentMileage: number;
  status: 'Active' | 'Inactive' | 'Under_Maintenance';
  purchaseDate: string | null;
  purchaseCost: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Employee {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  role: 'Driver' | 'Escort' | 'Maintenance_Employee';
  hireDate: string | null;
  status: 'Active' | 'Inactive';
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Client {
  id: number;
  name: string;
  vatNumber: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  postalCode: string | null;
  country: string;
  contactPerson: string | null;
  billingType: 'Monthly' | 'Per_Trip' | 'Mixed';
  defaultPaymentTermsDays: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Vendor {
  id: number;
  name: string;
  vatNumber: string | null;
  email: string | null;
  phone: string | null;
  fax: string | null;
  address: string | null;
  city: string | null;
  postalCode: string | null;
  country: string;
  contactPerson: string | null;
  serviceTypes: string[] | null;
  paymentTerms: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Invoice {
  id: number;
  invoiceNumber: string;
  clientId: number;
  contractId: number | null;
  invoiceDate: string;
  dueDate: string;
  invoiceType: 'Auto_Generated' | 'Manual' | 'Credit_Note';
  billingPeriodStart: string | null;
  billingPeriodEnd: string | null;
  subtotal: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  amountPaid: number;
  paymentStatus: 'Unpaid' | 'Partially_Paid' | 'Paid' | 'Overdue' | 'Cancelled';
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Trip {
  id: number;
  tripType: 'Predefined_Route' | 'Ad_Hoc';
  routeId: number | null;
  contractId: number | null;
  busId: number;
  driverId: number;
  escortId: number | null;
  clientId: number;
  departureDatetime: string;
  arrivalDatetime: string;
  startLocation: string;
  endLocation: string;
  passengersCount: number;
  isRoundTrip: boolean;
  tripPrice: number | null;
  status: 'Scheduled' | 'In_Progress' | 'Completed' | 'Cancelled';
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Contract {
  id: number;
  contractNumber: string;
  contractName: string;
  clientId: number;
  startDate: string;
  endDate: string;
  contractType: 'School_Season' | 'Army' | 'Recurring_Monthly' | 'One_Time' | 'Other';
  contractValue: number | null;
  depositAmount: number | null;
  billingFrequency: 'Per_Trip' | 'Weekly' | 'Monthly' | 'On_Completion';
  status: 'Draft' | 'Active' | 'Completed' | 'Cancelled';
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

// Dashboard types
export interface DashboardStats {
  revenue: { current: number; previous?: number; change?: number };
  expenses: { current: number; previous?: number; change?: number; breakdown?: Record<string, number> };
  profit: { current: number; previous?: number; change?: number };
  outstandingInvoices: { count: number; amount: number };
  outstandingBills: { count: number; amount: number };
  fleet: { total: number; active: number; maintenance: number; inactive: number };
  tripsThisMonth: number;
}

export interface Alert {
  type: string;
  entityType: string;
  entityId: number;
  entityName: string;
  message: string;
  expirationDate?: string;
  amount?: number;
}

export interface DashboardAlerts {
  critical: Alert[];
  warnings: Alert[];
  info: Alert[];
}
