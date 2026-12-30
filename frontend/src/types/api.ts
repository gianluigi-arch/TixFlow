export type Role = 'PARTICIPANT' | 'PANITIA';

export type TicketStatus = 'VALID' | 'USED' | 'CANCELLED';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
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
  creator?: UserSummary;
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
