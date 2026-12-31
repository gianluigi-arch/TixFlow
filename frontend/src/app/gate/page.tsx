'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { ExternalLink, Loader2, QrCode } from 'lucide-react';
import { buildGateAppUrl } from '@/lib/gateUrl';

function GateRedirectNotice() {
  const searchParams = useSearchParams();
  const code = searchParams.get('code') || undefined;
  const [targetUrl, setTargetUrl] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const url = buildGateAppUrl(code);
    setTargetUrl(url);
    setChecked(true);
    if (url) {
      window.location.replace(url);
    }
  }, [code]);

  if (!checked) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--bg-canvas)] px-4 pt-20">
        <div className="flex items-center gap-2.5 text-sm text-[var(--text-secondary)]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary-ink)]" />
          Memeriksa portal scanner gerbang...
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--bg-canvas)] px-4 pb-12 pt-24">
      <div className="w-full max-w-md rounded-[28px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-center shadow-[var(--shadow-card)] sm:p-8">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
          <QrCode className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 font-display text-3xl font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
          Portal Scanner Terpisah
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          Halaman kerja petugas scan barcode Hari-H kini berjalan di web khusus yang terpisah dari web utama TixFlow.
        </p>

        {targetUrl ? (
          <a
            href={targetUrl}
            className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 text-xs font-bold uppercase tracking-[0.12em] text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)]"
          >
            Buka Web Gate Scanner
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : (
          <p className="mt-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-3 text-xs text-[var(--text-muted)]">
            Minta link Web Gate Scanner khusus dari Admin Event atau Developer Anda.
          </p>
        )}
      </div>
    </div>
  );
}

export default function GateRedirectPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--bg-canvas)] pt-20">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary-ink)]" />
        </div>
      }
    >
      <GateRedirectNotice />
    </Suspense>
  );
}
