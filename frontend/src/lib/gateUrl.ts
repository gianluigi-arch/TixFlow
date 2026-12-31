export function normalizeGateBaseUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function getGateAppBaseUrl(): string | null {
  const configured = normalizeGateBaseUrl(process.env.NEXT_PUBLIC_GATE_APP_URL);
  if (configured) return configured;

  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ) {
    return 'http://localhost:3001';
  }
  return null;
}

export function buildGateAppUrl(code?: string | null): string | null {
  const base = getGateAppBaseUrl();
  if (!base) return null;
  const trimmedCode = code?.trim();
  if (!trimmedCode) return base;
  return `${base}/?code=${encodeURIComponent(trimmedCode)}`;
}
