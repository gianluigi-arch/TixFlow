'use client';

import Link from 'next/link';
import { AlertCircle, Inbox, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import type { Role } from '@/types/api';

export function ConcertCardSkeleton() {
  return (
    <div className="min-w-0" aria-hidden="true">
      <div className="tix-skeleton relative aspect-square w-full overflow-hidden rounded-[2px]">
        <span className="absolute right-3 top-3 h-2 w-2 rounded-full bg-white/25" />
        <div className="absolute inset-x-0 bottom-0 space-y-2 p-3.5 sm:p-4">
          <div className="h-2 w-14 rounded-full bg-white/25" />
          <div className="h-5 w-3/4 rounded-[3px] bg-white/25" />
          <div className="h-2.5 w-2/3 rounded-full bg-white/20" />
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2 px-0.5">
        <div className="tix-skeleton h-2.5 w-20 rounded-full" />
        <div className="tix-skeleton h-2.5 w-12 rounded-full" />
      </div>
    </div>
  );
}

export function EventCardSkeleton() {
  return (
    <div
      className="overflow-hidden rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)]"
      aria-hidden="true"
    >
      <div className="flex flex-col md:flex-row">
        <div className="flex flex-1 flex-col gap-4 p-5 sm:flex-row sm:p-6 md:w-3/4">
          <div className="tix-skeleton h-36 w-full shrink-0 rounded-2xl sm:h-32 sm:w-44" />
          <div className="flex-1 space-y-3">
            <div className="tix-skeleton h-4 w-28 rounded-full" />
            <div className="tix-skeleton h-6 w-3/4 rounded-md" />
            <div className="tix-skeleton h-3.5 w-full rounded-full" />
            <div className="tix-skeleton h-3.5 w-1/2 rounded-full" />
          </div>
        </div>
        <div className="flex flex-col justify-between gap-4 border-t border-dashed border-[var(--border-default)] bg-[var(--bg-subtle)] p-5 sm:p-6 md:w-1/4 md:border-l md:border-t-0">
          <div className="space-y-2">
            <div className="tix-skeleton h-5 w-24 rounded-md" />
            <div className="tix-skeleton h-5 w-20 rounded-full" />
          </div>
          <div className="tix-skeleton h-11 w-full rounded-full" />
        </div>
      </div>
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div
      className="min-h-[100dvh] w-full bg-[var(--bg-canvas)] px-4 pb-14 pt-20 sm:px-6 lg:px-8"
      aria-hidden="true"
    >
      <div className="mx-auto max-w-[1440px]">
        {/* Top 3-column pill nav skeleton */}
        <div className="mb-5 flex items-center justify-between gap-3 sm:grid sm:grid-cols-3">
          <div className="tix-skeleton h-9 w-24 justify-self-start rounded-full" />
          <div className="tix-skeleton h-10 w-80 max-w-full justify-self-center rounded-full" />
          <div className="tix-skeleton hidden h-9 w-28 justify-self-end rounded-full sm:block" />
        </div>

        {/* 12-column Bento skeleton */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-8">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
              <div className="min-h-[206px] rounded-[26px] bg-[var(--bg-elevated)] p-6 ring-1 ring-[var(--border-default)] md:col-span-8">
                <div className="flex gap-2">
                  <div className="tix-skeleton h-5 w-24 rounded-full" />
                  <div className="tix-skeleton h-5 w-28 rounded-full" />
                </div>
                <div className="tix-skeleton mt-10 h-9 w-3/4 rounded-lg" />
                <div className="tix-skeleton mt-3 h-4 w-1/2 rounded-full" />
              </div>
              <div className="grid grid-cols-2 gap-4 md:col-span-4 md:grid-cols-1">
                <div className="rounded-[24px] bg-[var(--bg-elevated)] p-4 ring-1 ring-[var(--border-default)]">
                  <div className="tix-skeleton h-3 w-24 rounded-full" />
                  <div className="tix-skeleton mt-2 h-8 w-20 rounded-md" />
                  <div className="tix-skeleton mt-3 h-1.5 w-full rounded-full" />
                </div>
                <div className="rounded-[24px] bg-[var(--bg-elevated)] p-4 ring-1 ring-[var(--border-default)]">
                  <div className="tix-skeleton h-3 w-20 rounded-full" />
                  <div className="tix-skeleton mt-2 h-8 w-28 rounded-md" />
                  <div className="tix-skeleton mt-3 h-3 w-24 rounded-full" />
                </div>
              </div>
            </div>

            <div className="rounded-[26px] bg-[var(--bg-elevated)] p-6 ring-1 ring-[var(--border-default)] lg:min-h-[342px]">
              <div className="flex items-center justify-between">
                <div className="tix-skeleton h-4 w-36 rounded-full" />
                <div className="tix-skeleton h-5 w-16 rounded-full" />
              </div>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="tix-skeleton h-52 rounded-[20px]" />
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-[26px] bg-[var(--bg-elevated)] p-5 ring-1 ring-[var(--border-default)] lg:col-span-4">
            <div className="flex items-center justify-between">
              <div className="tix-skeleton h-4 w-32 rounded-full" />
              <div className="tix-skeleton h-5 w-16 rounded-full" />
            </div>
            <div className="tix-skeleton mt-4 h-44 w-full rounded-[22px]" />
            <div className="tix-skeleton mt-4 h-16 w-full rounded-2xl" />
            <div className="mt-4 space-y-2.5">
              <div className="tix-skeleton h-3.5 w-full rounded-full" />
              <div className="tix-skeleton h-3.5 w-4/5 rounded-full" />
            </div>
            <div className="tix-skeleton mt-5 h-12 w-full rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function TicketCardSkeleton() {
  return (
    <div
      className="overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 sm:p-3"
      aria-hidden="true"
    >
      <div className="tix-skeleton h-[168px] w-full rounded-[22px]" />
      <div className="grid grid-cols-1 items-center gap-5 p-4 sm:p-5 md:grid-cols-12">
        <div className="space-y-3 md:col-span-8">
          <div className="tix-skeleton h-3 w-28 rounded-full" />
          <div className="tix-skeleton h-7 w-2/3 rounded-md" />
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="tix-skeleton h-14 rounded-2xl" />
            <div className="tix-skeleton h-14 rounded-2xl" />
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <div className="tix-skeleton h-9 w-28 rounded-full" />
            <div className="tix-skeleton h-9 w-28 rounded-full" />
            <div className="tix-skeleton h-9 w-24 rounded-full" />
          </div>
        </div>
        <div className="flex flex-col items-center justify-center md:col-span-4">
          <div className="tix-skeleton h-36 w-36 rounded-2xl" />
          <div className="tix-skeleton mt-2 h-2.5 w-32 rounded-full" />
        </div>
      </div>
    </div>
  );
}

export function ErrorBanner({
  title = 'Terjadi Kesalahan',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-5 text-[var(--status-danger-text)] backdrop-blur-sm"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-xs font-bold uppercase tracking-[0.14em]">
              {title}
            </h2>
            <p className="mt-1.5 text-sm opacity-90">{message}</p>
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-full border border-[var(--status-danger-border)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--status-danger-text)] transition hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Coba Lagi
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-[24px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-12 text-center shadow-[var(--shadow-card)]">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="text-base font-bold text-[var(--text-primary)]">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">
        {description}
      </p>
      {actionLabel && actionHref && (
        <div className="mt-6">
          <Link
            href={actionHref}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            {actionLabel}
          </Link>
        </div>
      )}
      {actionLabel && !actionHref && onAction && (
        <div className="mt-6">
          <button
            type="button"
            onClick={onAction}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}

export function RoleGuardNotice({
  mode,
  requiredRole,
  redirectPath,
}: {
  mode: 'unauthenticated' | 'forbidden';
  requiredRole: Role | 'ADMIN';
  redirectPath: string;
}) {
  const roleLabel =
    requiredRole === 'ADMIN'
      ? 'Developer / Admin Event'
      : requiredRole === 'SUPER_ADMIN'
        ? 'Developer (Super Admin)'
        : requiredRole === 'PANITIA'
          ? 'Admin Event'
          : 'Penonton';

  if (mode === 'unauthenticated') {
    return (
      <div className="mx-auto max-w-lg rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center shadow-[var(--shadow-card)]">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
          <Lock className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-[var(--text-primary)]">
          Autentikasi Diperlukan
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Silakan masuk dengan akun{' '}
          <strong className="text-[var(--text-primary)]">{roleLabel}</strong>{' '}
          untuk mengakses halaman ini.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href={`/login?redirect=${encodeURIComponent(redirectPath)}`}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            Masuk Sekarang
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            Kembali ke Katalog
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="mx-auto max-w-lg rounded-[24px] border border-[var(--status-danger-border)] bg-[var(--bg-surface)] p-8 text-center shadow-[var(--shadow-card)]"
    >
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-bold text-[var(--text-primary)]">
        Akses Ditolak (403)
      </h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        Halaman ini hanya tersedia untuk peran{' '}
        <strong className="text-[var(--text-primary)]">{roleLabel}</strong>.
        Akun Anda saat ini tidak memiliki izin untuk membuka halaman ini.
      </p>
      <div className="mt-6">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--surface-ink)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--surface-ink-text)] transition hover:bg-[var(--surface-ink-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
        >
          Kembali ke Beranda
        </Link>
      </div>
    </div>
  );
}
