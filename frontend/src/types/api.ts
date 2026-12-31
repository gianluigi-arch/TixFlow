export type Role = 'PARTICIPANT' | 'PANITIA' | 'SUPER_ADMIN';

export type TicketStatus = 'VALID' | 'USED' | 'CANCELLED';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive?: boolean;
  createdAt: string;
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
}

export interface EventManagerSummary extends UserSummary {
  isActive?: boolean;
}

export interface EventSummary {
  id: string;
  title: string;
  description?: string;
  eventDate: string;
  location: string;
}

export interface TicketTier {
  id: string;
  eventId: string;
  name: string;
  price: number;
  totalQuota: number;
  remainingQuota: number;
  event?: EventSummary;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  eventDate: string;
  location: string;
  createdBy: string;
  managedBy?: string | null;
  creator?: UserSummary;
  manager?: EventManagerSummary | null;
  ticketTiers: TicketTier[];
}

export interface TicketItem {
  orderId?: string | null;
  id: string;
  ticketCode: string;
  userId: string;
  tierId: string;
  seatNumber?: string | null;
  status: TicketStatus;
  checkedInAt: string | null;
  checkedInByName?: string | null;
  scannerSessionId?: string | null;
  createdAt: string;
  user?: UserSummary;
  tier?: TicketTier & {
    event?: EventSummary;
  };
}

export interface BookedSeatItem {
  tierId: string;
  seatNumber: string;
}

export interface HeldSeatItem {
  tierId: string;
  seatNumber: string;
  expiresAt: string;
}

export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'EXPIRED' | 'CANCELLED';

export type PaymentMethod =
  | 'QRIS'
  | 'VA_BCA'
  | 'VA_MANDIRI'
  | 'VA_BNI'
  | 'GOPAY'
  | 'OVO';

export interface OrderItem {
  id: string;
  orderCode: string;
  userId: string;
  tierId: string;
  seatNumber?: string | null;
  quantity?: number;
  amount: number;
  adminFee: number;
  totalAmount: number;
  paymentMethod?: PaymentMethod | null;
  paymentRef?: string | null;
  snapToken?: string | null;
  providerStatus?: string | null;
  providerPaymentType?: string | null;
  reconciliationNote?: string | null;
  status: OrderStatus;
  expiresAt: string;
  paidAt?: string | null;
  ticketId?: string | null;
  createdAt: string;
  tier?: TicketTier & {
    event?: EventSummary;
  };
  ticket?: TicketItem | null;
  tickets?: TicketItem[];
}

export interface SnapTokenResponse {
  snapToken: string;
  snapRedirectUrl: string;
  clientKey: string;
  snapJsUrl: string;
  expiresAt: string;
}

export interface FieldValidationError {
  field: string;
  message: string;
}

export interface ApiErrorPayload {
  status: 'error';
  message: string;
  errors?: FieldValidationError[];
}

export interface OrganizerAccountItem {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  managedEvents: Array<{
    id: string;
    title: string;
    eventDate: string;
    location: string;
  }>;
}

export type PaymentChannel = PaymentMethod | 'FREE' | 'OTHER';

export interface AdminPaymentItem {
  id: string;
  orderCode: string;
  status: OrderStatus;
  quantity: number;
  seatNumber?: string | null;
  amount: number;
  adminFee?: number;
  totalAmount?: number;
  channel: PaymentChannel;
  paymentMethod?: PaymentMethod | null;
  providerPaymentType?: string | null;
  paymentRef?: string | null;
  providerTransactionId?: string | null;
  providerStatus?: string | null;
  reconciliationNote?: string | null;
  createdAt: string;
  expiresAt: string;
  paidAt?: string | null;
  buyer: UserSummary;
  tier: { id: string; name: string };
  event: { id: string; title: string; managerName: string | null };
  ticketCount: number;
}

export interface AdminPaymentSummary {
  totals: {
    paidOrders: number;
    pendingOrders: number;
    expiredOrCancelledOrders: number;
    needsReconciliationCount: number;
    organizerRevenue: number;
    platformFeeRevenue?: number;
    grossRevenue?: number;
  };
  byPaymentMethod: Array<{
    method: PaymentChannel;
    count: number;
    amount: number;
    totalAmount?: number;
  }>;
  byEvent?: Array<{
    eventId: string;
    title: string;
    managerName: string | null;
    paidOrders: number;
    organizerRevenue: number;
    platformFeeRevenue: number;
    grossRevenue: number;
    needsReconciliationCount: number;
  }>;
}

export type ScannerCodeStatus = 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'REVOKED';

export interface ScannerAccessCodeItem {
  id: string;
  eventId: string;
  codeHint: string;
  label: string | null;
  startsAt: string;
  expiresAt: string;
  maxDevices: number;
  revokedAt: string | null;
  createdAt: string;
  createdBy?: { id: string; name: string; role: Role };
  status: ScannerCodeStatus;
  activeDeviceCount: number;
}

export interface ScannerSessionItem {
  id: string;
  accessCodeId: string;
  eventId: string;
  staffName: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface GateSessionInfo {
  id: string;
  staffName: string;
  event: {
    id: string;
    title: string;
    eventDate: string;
    location: string;
  };
  startsAt: string;
  expiresAt: string;
}
