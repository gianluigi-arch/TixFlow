import { isIP } from 'node:net';
import { z } from 'zod';

function exactOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === value && !url.hostname.includes('*');
  } catch { return false; }
}
function validProxy(value: string): boolean {
  const [address, prefix, extra] = value.split('/');
  const family = isIP(address);
  return !extra && family !== 0 && (prefix === undefined ||
    (/^\d+$/.test(prefix) && Number(prefix) > 0 && Number(prefix) <= (family === 4 ? 32 : 128)));
}
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PAYMENT_PROVIDER: z.enum(['none', 'midtrans']).default('none'),
  MIDTRANS_IS_PRODUCTION: z.enum(['true', 'false']).default('false'),
  MIDTRANS_SERVER_KEY: z.string().trim().optional(),
  MIDTRANS_CLIENT_KEY: z.string().trim().optional(),
  MIDTRANS_SIGNATURE_SECRET_KEY: z.string().trim().optional(),
  PAYMENT_SIMULATION: z.enum(['true', 'false']).default('false'),
  ALLOW_DEMO_SEED: z.enum(['true', 'false']).default('false'),
  PORT: z.coerce.number().int().positive().max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().regex(/^[1-9]\d*[smhd]$/, 'Use a positive duration with s/m/h/d units').default('7d'),
  CORS_ORIGIN: z.string().refine(exactOrigin, 'CORS_ORIGIN must be one exact HTTP(S) origin, without path or wildcard').default('http://localhost:3000'),
  GATE_ORIGIN: z.preprocess(
    value => (typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value),
    z.string().refine(exactOrigin, 'GATE_ORIGIN must be one exact HTTP(S) origin, without path or wildcard').optional(),
  ),
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  TRUST_PROXY_CIDRS: z.string().default('').transform(value => value.split(',').map(v => v.trim()).filter(Boolean))
    .refine(values => values.every(validProxy), 'TRUST_PROXY_CIDRS must contain explicit IPs/CIDRs; wildcard trust is forbidden'),
  TRUST_PROXY_HOPS: z.preprocess(
    value => {
      if (value === undefined || value === '') return undefined;
      if (typeof value === 'string' && !/^\d+$/.test(value.trim())) return NaN;
      return Number(value);
    },
    z.number().int().min(1, 'TRUST_PROXY_HOPS must be 1 or 2').max(2, 'TRUST_PROXY_HOPS must be 1 or 2').optional(),
  ),
}).superRefine((config, ctx) => {
  const issue = (field: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message });
  if (config.TRUST_PROXY_HOPS !== undefined && config.TRUST_PROXY_CIDRS.length > 0) {
    issue('TRUST_PROXY_HOPS', 'Set either TRUST_PROXY_HOPS or TRUST_PROXY_CIDRS, not both');
  }
  if (config.PAYMENT_PROVIDER === 'midtrans') {
    if (!config.MIDTRANS_SERVER_KEY || config.MIDTRANS_SERVER_KEY.length < 10) {
      issue('MIDTRANS_SERVER_KEY', 'MIDTRANS_SERVER_KEY is required when PAYMENT_PROVIDER=midtrans');
    }
    if (!config.MIDTRANS_CLIENT_KEY || config.MIDTRANS_CLIENT_KEY.length < 10) {
      issue('MIDTRANS_CLIENT_KEY', 'MIDTRANS_CLIENT_KEY is required when PAYMENT_PROVIDER=midtrans');
    }
  }
  if (config.NODE_ENV !== 'production') return;
  if (config.JWT_SECRET.length < 32 || /(change[-_ ]?me|change-this|replace[-_ ]?me|example|test-only|tixflow-docker)/i.test(config.JWT_SECRET)) {
    issue('JWT_SECRET', 'Production requires a unique secret of at least 32 characters, without demo placeholders');
  }
  if (!config.CORS_ORIGIN.startsWith('https://')) issue('CORS_ORIGIN', 'Production requires an HTTPS frontend origin');
  if (config.GATE_ORIGIN && !config.GATE_ORIGIN.startsWith('https://')) issue('GATE_ORIGIN', 'Production requires an HTTPS gate origin');
  if (config.COOKIE_SECURE === 'false') issue('COOKIE_SECURE', 'Secure cookies cannot be disabled in production');
  if (config.PAYMENT_SIMULATION === 'true') issue('PAYMENT_SIMULATION', 'Payment simulation is forbidden in production');
  if (config.ALLOW_DEMO_SEED === 'true') issue('ALLOW_DEMO_SEED', 'Demo seed is forbidden in production');
  try {
    const url = new URL(config.DATABASE_URL);
    const password = decodeURIComponent(url.password);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.username || password.length < 16 || /^(postgres|password|changeme|admin)$/i.test(password)) {
      issue('DATABASE_URL', 'Production requires PostgreSQL credentials with a nondefault password of at least 16 characters');
    }
  } catch { issue('DATABASE_URL', 'Invalid production database configuration'); }
});

export function parseEnvironment(values: Record<string, string | undefined>) {
  const parsed = envSchema.safeParse(values);
  if (!parsed.success) {
    // Never include input values: connection URLs and secrets must not enter logs.
    const details = parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}
