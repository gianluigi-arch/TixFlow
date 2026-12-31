import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Ticket,
  UserCheck,
} from 'lucide-react';
import type { Role, TicketStatus } from '@/types/api';

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  if (status === 'VALID') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[var(--accent-brand-ink)]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Tiket Valid
      </span>
    );
  }

  if (status === 'USED') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Sudah Masuk
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--status-danger-text)]">
      <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Dibatalkan
    </span>
  );
}

export function QuotaBadge({
  remainingQuota,
  totalQuota,
}: {
  remainingQuota: number;
  totalQuota: number;
}) {
  if (remainingQuota <= 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--status-danger-text)]">
        <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Kuota Habis
      </span>
    );
  }

  const ratio = totalQuota > 0 ? remainingQuota / totalQuota : 0;
  if (remainingQuota <= 5 || ratio <= 0.2) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--status-warning-text)]">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Sisa {remainingQuota}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--status-success-text)]">
      <Ticket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Tersedia ({remainingQuota})
    </span>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  if (role === 'SUPER_ADMIN') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-brand)] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[var(--accent-brand-ink)]">
        <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
        DEVELOPER
      </span>
    );
  }

  if (role === 'PANITIA') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--status-warning-text)]">
        <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
        ADMIN EVENT
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-primary-subtle)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-primary-ink)]">
      <UserCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
      PENONTON
    </span>
  );
}
