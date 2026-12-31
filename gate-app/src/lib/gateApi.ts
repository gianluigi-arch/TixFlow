export interface GateSessionInfo {
  sessionId: string;
  staffName: string;
  startsAt: string;
  expiresAt: string;
  event: {
    id: string;
    title: string;
    eventDate: string;
    location: string;
  };
}

export interface GateTicketInfo {
  id: string;
  ticketCode: string;
  seatNumber?: string | null;
  status: 'VALID' | 'USED' | 'CANCELLED';
  checkedInAt?: string | null;
  checkedInByName?: string | null;
  user?: {
    id: string;
    name: string;
    email: string;
  };
  tier?: {
    id: string;
    name: string;
    price: number;
    event?: {
      id: string;
      title: string;
      eventDate: string;
      location: string;
    };
  };
}

export class GateApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'GateApiError';
    this.status = status;
  }
}

interface ApiEnvelope<T> {
  status?: 'success' | 'error';
  message?: string;
  data?: T;
}

async function requestGateApi<T>(
  path: string,
  options: RequestInit = {},
): Promise<ApiEnvelope<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new GateApiError(0, 'Tidak dapat terhubung ke server TixFlow. Periksa jaringan Anda.');
  }

  let payload: ApiEnvelope<T> = {};
  try {
    payload = (await response.json()) as ApiEnvelope<T>;
  } catch {
    // Non-JSON response fallback
  }

  if (!response.ok) {
    throw new GateApiError(
      response.status,
      payload.message || `Permintaan gagal (${response.status})`,
    );
  }

  return payload;
}

export const gateApi = {
  async redeem(code: string, staffName: string): Promise<GateSessionInfo> {
    const res = await requestGateApi<{ session: GateSessionInfo }>('/api/gate/redeem', {
      method: 'POST',
      body: JSON.stringify({ code, staffName }),
    });
    if (!res.data?.session) {
      throw new GateApiError(500, 'Respons sesi gerbang tidak valid.');
    }
    return res.data.session;
  },

  async session(): Promise<GateSessionInfo> {
    const res = await requestGateApi<{ session: GateSessionInfo }>('/api/gate/session', {
      cache: 'no-store',
    });
    if (!res.data?.session) {
      throw new GateApiError(401, 'Sesi petugas belum aktif.');
    }
    return res.data.session;
  },

  async logout(): Promise<void> {
    await requestGateApi('/api/gate/logout', { method: 'POST' });
  },

  async checkin(ticketCode: string): Promise<{ message: string; ticket: GateTicketInfo }> {
    const res = await requestGateApi<{ ticket: GateTicketInfo }>('/api/tickets/checkin', {
      method: 'POST',
      headers: { 'X-TixFlow-Actor': 'scanner' },
      body: JSON.stringify({ ticketCode }),
    });
    if (!res.data?.ticket) {
      throw new GateApiError(500, 'Respons check-in tidak valid.');
    }
    return {
      message: res.message || 'Check-in berhasil.',
      ticket: res.data.ticket,
    };
  },
};

export function formatGateDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
