'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Eye, EyeOff, Loader2, Play, ShieldCheck, Ticket } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors([]);

    if (password.length < 8) {
      setError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setIsSubmitting(true);
    try {
      await register(name.trim(), email.trim(), password);
      router.push('/');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.errors && err.errors.length > 0) {
          setFieldErrors(err.errors.map((item) => item.message));
        }
      } else {
        setError('Gagal mendaftarkan akun. Silakan coba lagi.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-[100dvh] bg-[var(--bg-canvas)] lg:grid-cols-12">
      {/* Left Form Panel */}
      <div className="flex items-center justify-center bg-[var(--bg-surface)] px-6 pb-12 pt-24 sm:px-12 lg:col-span-6 lg:border-r lg:border-[var(--border-default)] xl:col-span-5">
        <div className="w-full max-w-md">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--accent-primary-ink)]">
            Profil Peserta Baru
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold uppercase tracking-wide text-[var(--text-primary)]">
            Daftar Akun Peserta
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Buat akun untuk memesan tiket konser Tur Dunia &amp; lokal Indonesia dengan QR pass instan.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-sm text-[var(--status-danger-text)]"
            >
              <p className="font-semibold">{error}</p>
              {fieldErrors.length > 0 && (
                <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-xs opacity-90">
                  {fieldErrors.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="register-name"
                className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]"
              >
                Nama Lengkap
              </label>
              <input
                id="register-name"
                type="text"
                autoComplete="name"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Budi Santoso"
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="register-email"
                className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]"
              >
                Email
              </label>
              <input
                id="register-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="register-password"
                className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  aria-describedby="register-password-hint"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] py-2.5 pl-3.5 pr-12 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p
                id="register-password-hint"
                className="mt-1.5 text-[11px] text-[var(--text-muted)]"
              >
                Gunakan minimal 8 karakter.
              </p>
            </div>

            <div>
              <label
                htmlFor="register-confirm-password"
                className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]"
              >
                Konfirmasi Kata Sandi
              </label>
              <input
                id="register-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi kata sandi"
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="group mt-2 flex h-14 w-full items-center justify-between rounded-full bg-[var(--accent-primary)] px-6 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-primary-text)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            >
              <span>{isSubmitting ? 'MENDAFTARKAN...' : 'BUAT AKUN'}</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-white transition group-hover:bg-white/30">
                {isSubmitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="ml-0.5 h-3 w-3 fill-current" aria-hidden="true" />
                )}
              </span>
            </button>
          </form>

          <p className="mt-7 text-sm text-[var(--text-secondary)]">
            Sudah punya akun?{' '}
            <Link
              href="/login"
              className="font-semibold text-[var(--accent-primary-ink)] underline-offset-4 transition hover:underline"
            >
              Masuk di sini
            </Link>
          </p>
        </div>
      </div>

      {/* Right Cinematic Artwork Panel */}
      <div className="keep-dark relative hidden overflow-hidden lg:col-span-6 lg:block xl:col-span-7">
        <img
          src="/images/concerts/a7x-cover.jpg"
          alt="Konser rock live Avenged Sevenfold"
          className="h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#121110] via-[#121110]/55 to-[#121110]/25" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#1B1A18]/85 via-transparent to-transparent" />

        <div className="absolute inset-x-0 bottom-0 p-10 xl:p-14">
          <div className="grid max-w-xl grid-cols-2 gap-6 border-t border-white/15 pt-6">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C6F135]">
                <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                Instant E-Ticket
              </span>
              <p className="mt-1.5 text-sm font-semibold text-white">
                QR Pass Siap Dipindai
              </p>
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-indigo-300">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Anti-Overselling
              </span>
              <p className="mt-1.5 text-sm font-semibold text-white">
                Kuota Aman Saat Rebutan
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
