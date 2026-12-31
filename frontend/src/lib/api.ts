import type {
  AdminPaymentItem,
  AdminPaymentSummary,
  ApiErrorPayload,
  BookedSeatItem,
  EventItem,
  FieldValidationError,
  GateSessionInfo,
  HeldSeatItem,
  OrderItem,
  OrderStatus,
  OrganizerAccountItem,
  PaymentChannel,
  PaymentMethod,
  ScannerAccessCodeItem,
  ScannerSessionItem,
  SnapTokenResponse,
  TicketItem,
  TicketTier,
  User,
} from '@/types/api';

const rawApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
export const API_BASE_URL =
  rawApiUrl === 'same-origin'
    ? ''
    : (rawApiUrl || 'http://localhost:4000').replace(/\/+$/, '');

export class ApiError extends Error {
  public readonly status: number;
  public readonly errors?: FieldValidationError[];

  constructor(
    status: number,
    message: string,
    errors?: FieldValidationError[],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(
      0,
      `Tidak dapat terhubung ke server backend (${API_BASE_URL}). Pastikan API sedang berjalan.`,
    );
  }

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errPayload = payload as Partial<ApiErrorPayload> | null;
    throw new ApiError(
      response.status,
      errPayload?.message || `Permintaan gagal dengan status ${response.status}.`,
      errPayload?.errors,
    );
  }

  return payload as T;
}

interface SuccessEnvelope<T> {
  status: 'success';
  message?: string;
  data: T;
}

export const authApi = {
  async register(body: { name: string; email: string; password: string }): Promise<User> {
    const res = await apiFetch<SuccessEnvelope<{ user: User }>>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return res.data.user;
  },

  async login(body: { email: string; password: string }): Promise<User> {
    const res = await apiFetch<SuccessEnvelope<{ user: User }>>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return res.data.user;
  },

  async logout(): Promise<void> {
    await apiFetch<{ status: 'success'; message: string }>('/api/auth/logout', {
      method: 'POST',
    });
  },

  async me(): Promise<User> {
    const res = await apiFetch<SuccessEnvelope<{ user: User }>>('/api/auth/me');
    return res.data.user;
  },
};

export const eventsApi = {
  async managed(): Promise<EventItem[]> {
    const res = await apiFetch<SuccessEnvelope<{ events: EventItem[] }>>('/api/events/managed');
    return res.data.events;
  },
  async list(): Promise<EventItem[]> {
    const res = await apiFetch<SuccessEnvelope<{ events: EventItem[] }>>('/api/events');
    return res.data.events;
  },

  async getById(id: string): Promise<EventItem> {
    const res = await apiFetch<SuccessEnvelope<{ event: EventItem }>>(`/api/events/${id}`);
    return res.data.event;
  },

  async getSeats(id: string): Promise<{
    bookedSeats: BookedSeatItem[];
    heldSeats: HeldSeatItem[];
  }> {
    const res = await apiFetch<
      SuccessEnvelope<{
        eventId: string;
        bookedSeats: BookedSeatItem[];
        heldSeats?: HeldSeatItem[];
      }>
    >(`/api/events/${id}/seats`);
    return {
      bookedSeats: res.data.bookedSeats,
      heldSeats: res.data.heldSeats ?? [],
    };
  },

  async create(body: {
    title: string;
    description: string;
    eventDate: string;
    location: string;
    adminAccount?: { name: string; email: string; password: string };
    managedByUserId?: string;
  }): Promise<{
    event: EventItem;
    assignedAdmin: { id: string; name: string; email: string; role: string; isActive: boolean };
  }> {
    const res = await apiFetch<
      SuccessEnvelope<{
        event: EventItem;
        assignedAdmin: { id: string; name: string; email: string; role: string; isActive: boolean };
      }>
    >('/api/events', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return res.data;
  },

  async reassignManager(
    eventId: string,
    body: {
      adminAccount?: { name: string; email: string; password: string };
      managedByUserId?: string;
    },
  ): Promise<{
    event: EventItem;
    assignedAdmin: { id: string; name: string; email: string; role: string; isActive: boolean };
  }> {
    const res = await apiFetch<
      SuccessEnvelope<{
        event: EventItem;
        assignedAdmin: { id: string; name: string; email: string; role: string; isActive: boolean };
      }>
    >(`/api/events/${eventId}/manager`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    return res.data;
  },

  async createTier(
    eventId: string,
    body: { name: string; price: number; totalQuota: number },
  ): Promise<TicketTier> {
    const res = await apiFetch<SuccessEnvelope<{ tier: TicketTier }>>(
      `/api/events/${eventId}/tiers`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
    return res.data.tier;
  },
};

export const ordersApi = {
  async create(tierId: string, seatNumber: string | undefined, quantity: number, idempotencyKey: string): Promise<OrderItem> {
    const payload: { tierId: string; seatNumber?: string; quantity?: number } = { tierId };
    if (seatNumber) payload.seatNumber = seatNumber;
    if (quantity && quantity > 1) payload.quantity = quantity;
    const res = await apiFetch<SuccessEnvelope<{ order: OrderItem }>>(
      '/api/orders',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(payload),
      },
    );
    return res.data.order;
  },

  async myOrders(): Promise<OrderItem[]> {
    const res = await apiFetch<SuccessEnvelope<{ orders: OrderItem[] }>>(
      '/api/orders/my',
    );
    return res.data.orders;
  },

  async getById(orderId: string): Promise<OrderItem> {
    const res = await apiFetch<SuccessEnvelope<{ order: OrderItem }>>(
      `/api/orders/${orderId}`,
    );
    return res.data.order;
  },

  async createSnapToken(orderId: string): Promise<SnapTokenResponse> {
    const res = await apiFetch<SuccessEnvelope<SnapTokenResponse>>(
      `/api/orders/${orderId}/snap-token`,
      {
        method: 'POST',
      },
    );
    return res.data;
  },

  async sync(
    orderId: string,
  ): Promise<{ order: OrderItem; tickets: TicketItem[]; outcome: string }> {
    const res = await apiFetch<
      SuccessEnvelope<{ order: OrderItem; tickets: TicketItem[]; outcome: string }>
    >(`/api/orders/${orderId}/sync`, {
      method: 'POST',
    });
    return res.data;
  },

  async pay(
    orderId: string,
    paymentMethod: PaymentMethod,
  ): Promise<{ order: OrderItem; ticket: TicketItem; tickets: TicketItem[] }> {
    const res = await apiFetch<
      SuccessEnvelope<{ order: OrderItem; ticket: TicketItem; tickets: TicketItem[] }>
    >(`/api/orders/${orderId}/pay`, {
      method: 'POST',
      body: JSON.stringify({ paymentMethod }),
    });
    return res.data;
  },

  async cancel(orderId: string): Promise<OrderItem> {
    const res = await apiFetch<SuccessEnvelope<{ order: OrderItem }>>(
      `/api/orders/${orderId}/cancel`,
      {
        method: 'POST',
      },
    );
    return res.data.order;
  },
};

export const ticketsApi = {
  async myTickets(): Promise<TicketItem[]> {
    const res = await apiFetch<SuccessEnvelope<{ tickets: TicketItem[] }>>(
      '/api/tickets/my',
    );
    return res.data.tickets;
  },

  async checkin(
    ticketCode: string,
    options?: { actor?: 'scanner' },
  ): Promise<{ message: string; ticket: TicketItem }> {
    const res = await apiFetch<SuccessEnvelope<{ ticket: TicketItem }>>(
      '/api/tickets/checkin',
      {
        method: 'POST',
        headers: options?.actor === 'scanner' ? { 'X-TixFlow-Actor': 'scanner' } : undefined,
        body: JSON.stringify({ ticketCode }),
      },
    );
    return {
      message: res.message || 'Tiket berhasil check-in.',
      ticket: res.data.ticket,
    };
  },
};

export const adminApi = {
  async listOrganizers(): Promise<OrganizerAccountItem[]> {
    const res = await apiFetch<SuccessEnvelope<{ organizers: OrganizerAccountItem[] }>>(
      '/api/admin/organizers',
    );
    return res.data.organizers;
  },

  async resetOrganizerPassword(id: string, newPassword: string): Promise<string> {
    const res = await apiFetch<SuccessEnvelope<{ organizer: { id: string } }>>(
      `/api/admin/organizers/${id}/reset-password`,
      {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      },
    );
    return res.message || 'Password berhasil diperbarui.';
  },

  async revokeOrganizerSessions(id: string): Promise<string> {
    const res = await apiFetch<{ status: 'success'; message: string }>(
      `/api/admin/organizers/${id}/revoke-sessions`,
      { method: 'POST' },
    );
    return res.message;
  },

  async setOrganizerStatus(
    id: string,
    isActive: boolean,
  ): Promise<{ message: string; isActive: boolean }> {
    const res = await apiFetch<
      SuccessEnvelope<{ organizer: { id: string; isActive: boolean } }>
    >(`/api/admin/organizers/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
    return {
      message: res.message || 'Status akun diperbarui.',
      isActive: res.data.organizer.isActive,
    };
  },

  async listPayments(params: {
    eventId?: string;
    status?: OrderStatus;
    paymentMethod?: PaymentChannel;
    needsReconciliation?: boolean;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    orders: AdminPaymentItem[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const qs = new URLSearchParams();
    if (params.eventId) qs.set('eventId', params.eventId);
    if (params.status) qs.set('status', params.status);
    if (params.paymentMethod) qs.set('paymentMethod', params.paymentMethod);
    if (params.needsReconciliation !== undefined) {
      qs.set('needsReconciliation', String(params.needsReconciliation));
    }
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiFetch<
      SuccessEnvelope<{
        orders: AdminPaymentItem[];
        pagination: { page: number; limit: number; total: number; totalPages: number };
      }>
    >(`/api/admin/payments${suffix}`);
    return res.data;
  },

  async paymentSummary(eventId?: string): Promise<AdminPaymentSummary> {
    const suffix = eventId ? `?eventId=${encodeURIComponent(eventId)}` : '';
    const res = await apiFetch<SuccessEnvelope<AdminPaymentSummary>>(
      `/api/admin/payments/summary${suffix}`,
    );
    return res.data;
  },
};

export const scannerCodesApi = {
  async list(eventId: string): Promise<{
    event: { id: string; title: string; eventDate: string; location: string };
    codes: ScannerAccessCodeItem[];
    sessions: ScannerSessionItem[];
  }> {
    const res = await apiFetch<
      SuccessEnvelope<{
        event: { id: string; title: string; eventDate: string; location: string };
        codes: ScannerAccessCodeItem[];
        sessions: ScannerSessionItem[];
      }>
    >(`/api/events/${eventId}/scanner-codes`);
    return res.data;
  },

  async create(
    eventId: string,
    body: {
      label?: string;
      startsAt?: string;
      expiresAt?: string;
      maxDevices?: number;
      revokePrevious?: boolean;
    },
  ): Promise<{ accessCode: ScannerAccessCodeItem; plainCode: string }> {
    const res = await apiFetch<
      SuccessEnvelope<{ accessCode: ScannerAccessCodeItem; plainCode: string }>
    >(`/api/events/${eventId}/scanner-codes`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return res.data;
  },

  async update(
    eventId: string,
    codeId: string,
    body: { label?: string | null; startsAt?: string; expiresAt?: string; maxDevices?: number },
  ): Promise<ScannerAccessCodeItem> {
    const res = await apiFetch<SuccessEnvelope<{ accessCode: ScannerAccessCodeItem }>>(
      `/api/events/${eventId}/scanner-codes/${codeId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    );
    return res.data.accessCode;
  },

  async revokeCode(eventId: string, codeId: string): Promise<string> {
    const res = await apiFetch<{ status: 'success'; message: string }>(
      `/api/events/${eventId}/scanner-codes/${codeId}/revoke`,
      { method: 'POST' },
    );
    return res.message;
  },

  async revokeSession(eventId: string, sessionId: string): Promise<string> {
    const res = await apiFetch<{ status: 'success'; message: string }>(
      `/api/events/${eventId}/scanner-sessions/${sessionId}/revoke`,
      { method: 'POST' },
    );
    return res.message;
  },
};

export const gateApi = {
  async redeem(code: string, staffName: string): Promise<GateSessionInfo> {
    const res = await apiFetch<SuccessEnvelope<{ session: GateSessionInfo }>>(
      '/api/gate/redeem',
      {
        method: 'POST',
        body: JSON.stringify({ code, staffName }),
      },
    );
    return res.data.session;
  },

  async session(): Promise<GateSessionInfo> {
    const res = await apiFetch<SuccessEnvelope<{ session: GateSessionInfo }>>(
      '/api/gate/session',
    );
    return res.data.session;
  },

  async logout(): Promise<void> {
    await apiFetch<{ status: 'success'; message: string }>('/api/gate/logout', {
      method: 'POST',
    });
  },

  async checkin(ticketCode: string): Promise<{ message: string; ticket: TicketItem }> {
    return ticketsApi.checkin(ticketCode, { actor: 'scanner' });
  },
};
