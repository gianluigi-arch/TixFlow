'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Footer() {
  const pathname = usePathname();

  if (pathname === '/') {
    return null;
  }

  return (
    <footer className="border-t border-[var(--border-default)] bg-[var(--bg-canvas)] transition-colors duration-300">
      <div className="mx-auto flex max-w-[1600px] flex-col items-center justify-between gap-2 px-4 py-5 text-center text-[11px] uppercase tracking-[0.12em] text-[var(--text-secondary)] sm:flex-row sm:px-8 sm:text-left">
        <p className="font-semibold text-[var(--text-primary)]">
          <Link
            href="/"
            className="transition hover:text-[var(--accent-primary-ink)]"
          >
            TixFlow
          </Link>{' '}
          <span className="font-normal text-[var(--text-muted)]">
            — World Tour &amp; Local Concert Ticketing &amp; QR Access
          </span>
        </p>
        <p className="text-[var(--text-muted)]">
          Next.js • TypeScript • PostgreSQL Row-Level Locking
        </p>
      </div>
    </footer>
  );
}
