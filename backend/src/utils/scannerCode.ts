import crypto from 'node:crypto';

// Unambiguous Crockford-like 32-character alphabet (no 0/O, 1/I/L).
// 8 random characters = 32^8 = 2^40 (~1.1 trillion combinations).
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeScannerCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashOpaqueToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function generateScannerCode(): {
  plainCode: string;
  codeHash: string;
  codeHint: string;
} {
  const bytes = crypto.randomBytes(8);
  let chars = '';
  for (let i = 0; i < 8; i++) {
    chars += ALPHABET[bytes[i] % ALPHABET.length];
  }
  const part1 = chars.slice(0, 4);
  const part2 = chars.slice(4, 8);
  const plainCode = `TXF-${part1}-${part2}`;
  const normalized = normalizeScannerCode(plainCode);

  return {
    plainCode,
    codeHash: hashOpaqueToken(normalized),
    codeHint: `TXF-••••-${part2}`,
  };
}

export function generateSessionToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = crypto.randomBytes(32).toString('hex');
  return {
    rawToken,
    tokenHash: hashOpaqueToken(rawToken),
  };
}
