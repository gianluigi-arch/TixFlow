'use client';

import { useEffect, useState } from 'react';
import { LogOut, Moon, QrCode, Sun } from 'lucide-react';

interface GateHeaderProps {
  staffName?: string;
  loggingOut?: boolean;
  onLogout?: () => void;
}

export function GateHeader({ staffName, loggingOut, onLogout }: GateHeaderProps) {
  const [isLight, setIsLight] = useState(false);

  useEffect(() => {
    setIsLight(document.documentElement.dataset.theme === 'light');
  }, []);

  const toggleTheme = () => {
    const nextLight = !isLight;
    setIsLight(nextLight);
    if (nextLight) {
      document.documentElement.dataset.theme = 'light';
      document.documentElement.classList.remove('dark');
      try {
        localStorage.setItem('tixflow_gate_theme', 'light');
      } catch {
        // ignore storage restrictions
      }
    } else {
      document.documentElement.dataset.theme = 'dark';
      document.documentElement.classList.add('dark');
      try {
        localStorage.setItem('tixflow_gate_theme', 'dark');
      } catch {
        // ignore storage restrictions
      }
    }
  };

  return (
    <header className="tix-gate-header sticky top-0 z-30 border-b border-[var(--border-default)] backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-ink)] text-[var(--surface-ink-text)]">
            <QrCode className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="font-display text-lg font-extrabold uppercase tracking-[0.08em] text-[var(--text-primary)]">
              TixFlow Gate
            </p>
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
              {staffName ? `Petugas: ${staffName}` : 'Portal Scanner Hari-H'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isLight ? 'Ganti ke mode gelap' : 'Ganti ke mode terang'}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
          >
            {isLight ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {onLogout && (
            <button
              type="button"
              disabled={loggingOut}
              onClick={onLogout}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 text-xs font-bold text-[var(--status-danger-text)] transition hover:opacity-90 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Keluar
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
