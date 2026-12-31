'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarDays,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  QrCode,
  Sun,
  Ticket,
  Wifi,
  X,
} from 'lucide-react';
import { RoleBadge } from '@/components/StatusBadge';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();
  const { isLight, toggleTheme, overDarkHero } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [clock, setClock] = useState('');
  const [isScrolled, setIsScrolled] = useState(false);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    window.dispatchEvent(new Event('tixflow:navbar-mounted'));
  }, []);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pathname]);

  useEffect(() => {
    setProfileOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!profileOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileOpen]);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      setClock(`${hh}:${mm}`);
    };
    updateClock();
    const timer = window.setInterval(updateClock, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const handleGoHome = () => {
    setProfileOpen(false);
    setMobileOpen(false);
    window.dispatchEvent(new Event('tixflow:go-home'));
    if (pathname === '/') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      setMobileOpen(false);
      setProfileOpen(false);
      router.push('/login');
    } finally {
      setLoggingOut(false);
    }
  };

  const navLinks = [
    {
      href: '/',
      label: 'Katalog',
      icon: CalendarDays,
      show: true,
    },
    {
      href: '/my-tickets',
      label: 'Tiket Saya',
      icon: Ticket,
      show: user?.role === 'PARTICIPANT',
    },
    {
      href: '/admin/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      show: user?.role === 'PANITIA' || user?.role === 'SUPER_ADMIN',
    },
    {
      href: '/admin/scan',
      label: 'Scan QR',
      icon: QrCode,
      show: user?.role === 'PANITIA' || user?.role === 'SUPER_ADMIN',
    },
  ].filter((item) => item.show);

  const initials = user?.name
    ? user.name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('')
    : '';

  const darkHeroOverlay = overDarkHero && !isScrolled && !mobileOpen;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 h-16 transition-all duration-300 ${
        isScrolled || mobileOpen
          ? 'tix-header-scrolled border-b border-[var(--border-default)] shadow-[0_10px_28px_rgba(0,0,0,0.12)] backdrop-blur-md'
          : 'bg-transparent'
      }`}
    >
      <div className="relative mx-auto flex h-full max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-8">
        {/* Left: Live Clock, Signal & Brand */}
        <div className="flex items-center gap-4 sm:gap-5">
          <div
            className={`hidden items-center gap-2 font-mono text-xs font-medium tabular-nums sm:flex ${
              darkHeroOverlay ? 'text-white/85' : 'text-[var(--text-secondary)]'
            }`}
          >
            <span className="min-w-[40px] tracking-wider">{clock || '--:--'}</span>
            <Wifi
              className={`h-3.5 w-3.5 ${
                darkHeroOverlay ? 'text-white/70' : 'text-[var(--text-muted)]'
              }`}
              aria-hidden="true"
            />
          </div>

          <span
            className={`hidden h-4 w-px sm:block ${
              darkHeroOverlay ? 'bg-white/20' : 'bg-[var(--border-strong)]'
            }`}
            aria-hidden="true"
          />

          <Link
            href="/"
            onClick={handleGoHome}
            className={`inline-flex min-h-[40px] items-center gap-2.5 font-display text-xl font-bold uppercase tracking-[0.16em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
              darkHeroOverlay
                ? 'text-white hover:text-indigo-200'
                : 'text-[var(--text-primary)] hover:text-[var(--accent-primary-ink)]'
            }`}
          >
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-md border ${
                darkHeroOverlay
                  ? 'border-white/30 bg-[#121110]/70 text-[#F3EEE8]'
                  : 'border-[var(--border-strong)] bg-[var(--surface-ink)] text-[var(--surface-ink-text)]'
              }`}
            >
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>TixFlow</span>
          </Link>
        </div>

        {/* Center: Portal slot for page-specific floating pill switcher (desktop) */}
        <div
          id="navbar-center-slot"
          className="pointer-events-auto absolute left-1/2 hidden -translate-x-1/2 items-center justify-center lg:flex"
        />

        {/* Right: Portal slot for icon controls + Theme Toggle + User Avatar Dropdown / Auth */}
        <div className="hidden items-center gap-2.5 md:flex">
          <div id="navbar-right-slot" className="hidden items-center gap-2 lg:flex" />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isLight ? 'Aktifkan mode gelap' : 'Aktifkan mode terang'}
            title={isLight ? 'Mode Gelap' : 'Mode Terang (#F3EEE8)'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${
              darkHeroOverlay
                ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
            }`}
          >
            {isLight ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          {isLoading ? (
            <div
              className="h-9 w-9 animate-pulse rounded-full bg-[var(--bg-subtle)]"
              aria-hidden="true"
            />
          ) : user ? (
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label="Menu profil pengguna"
                className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border text-xs font-bold tracking-wider transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                  darkHeroOverlay
                    ? profileOpen
                      ? 'border-white/60 bg-white/20 text-white'
                      : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                    : profileOpen
                      ? 'border-[var(--surface-ink)] bg-[var(--surface-ink)] text-[var(--surface-ink-text)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                <span>{initials || 'U'}</span>
                <span
                  aria-hidden="true"
                  className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-canvas)] ${
                    user.role === 'PANITIA'
                      ? 'bg-amber-400'
                      : 'bg-[var(--accent-primary)]'
                  }`}
                />
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    role="menu"
                    aria-label="Menu akun"
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    className="tix-popover-glass absolute right-0 mt-3 w-64 origin-top-right rounded-[24px] border border-[var(--border-default)] p-2 text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-xl"
                  >
                    {/* Compact Borderless Identity Header */}
                    <div className="px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {user.name}
                        </p>
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 rounded-full ${
                              user.role === 'SUPER_ADMIN'
                                ? 'bg-[var(--accent-brand)]'
                                : user.role === 'PANITIA'
                                  ? 'bg-amber-400'
                                  : 'bg-[var(--accent-primary)]'
                            }`}
                          />
                          {user.role === 'SUPER_ADMIN'
                            ? 'Developer'
                            : user.role === 'PANITIA'
                              ? 'Admin Event'
                              : 'Peserta'}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                        {user.email}
                      </p>
                    </div>

                    <div
                      className="mx-2 my-1.5 h-px bg-[var(--border-default)]"
                      role="separator"
                    />

                    {/* Menu Items — Label LEFT, Icon RIGHT */}
                    <div role="group" className="space-y-0.5">
                      {(() => {
                        const catalogActive =
                          pathname === '/' || pathname.startsWith('/events/');
                        const itemCls = (active: boolean) =>
                          `group flex w-full items-center justify-between rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium transition-all duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ${
                            active
                              ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)]'
                          }`;

                        const iconCls = (active: boolean, accent: string) =>
                          active
                            ? accent
                            : 'text-[var(--text-muted)] group-hover:text-[var(--text-primary)]';

                        return (
                          <>
                            <Link
                              role="menuitem"
                              href="/"
                              onClick={handleGoHome}
                              className={itemCls(catalogActive)}
                            >
                              <span>Katalog Konser</span>
                              <CalendarDays
                                className={`h-[18px] w-[18px] transition-colors ${iconCls(
                                  catalogActive,
                                  'text-[var(--accent-primary-ink)]',
                                )}`}
                                aria-hidden="true"
                              />
                            </Link>

                            {user.role === 'PANITIA' || user.role === 'SUPER_ADMIN' ? (
                              <>
                                <Link
                                  role="menuitem"
                                  href="/admin/dashboard"
                                  onClick={() => setProfileOpen(false)}
                                  className={itemCls(
                                    pathname.startsWith('/admin/dashboard'),
                                  )}
                                >
                                  <span>
                                    {user.role === 'SUPER_ADMIN'
                                      ? 'Developer Console'
                                      : 'Dashboard Event'}
                                  </span>
                                  <LayoutDashboard
                                    className={`h-[18px] w-[18px] transition-colors ${iconCls(
                                      pathname.startsWith('/admin/dashboard'),
                                      'text-[var(--status-warning-text)]',
                                    )}`}
                                    aria-hidden="true"
                                  />
                                </Link>
                                <Link
                                  role="menuitem"
                                  href="/admin/scan"
                                  onClick={() => setProfileOpen(false)}
                                  className={itemCls(pathname.startsWith('/admin/scan'))}
                                >
                                  <span>Scan QR Gerbang</span>
                                  <QrCode
                                    className={`h-[18px] w-[18px] transition-colors ${iconCls(
                                      pathname.startsWith('/admin/scan'),
                                      'text-[var(--status-warning-text)]',
                                    )}`}
                                    aria-hidden="true"
                                  />
                                </Link>
                              </>
                            ) : (
                              <Link
                                role="menuitem"
                                href="/my-tickets"
                                onClick={() => setProfileOpen(false)}
                                className={itemCls(pathname.startsWith('/my-tickets'))}
                              >
                                <span>Tiket Saya</span>
                                <Ticket
                                  className={`h-[18px] w-[18px] transition-colors ${iconCls(
                                    pathname.startsWith('/my-tickets'),
                                    'text-[var(--accent-primary-ink)]',
                                  )}`}
                                  aria-hidden="true"
                                />
                              </Link>
                            )}

                            <button
                              type="button"
                              role="menuitem"
                              onClick={toggleTheme}
                              className={itemCls(false)}
                            >
                              <span>{isLight ? 'Mode Gelap' : 'Mode Terang'}</span>
                              {isLight ? (
                                <Moon
                                  className={`h-[18px] w-[18px] transition-colors ${iconCls(false, '')}`}
                                  aria-hidden="true"
                                />
                              ) : (
                                <Sun
                                  className={`h-[18px] w-[18px] transition-colors ${iconCls(false, '')}`}
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          </>
                        );
                      })()}
                    </div>

                    <div
                      className="mx-2 my-1.5 h-px bg-[var(--border-default)]"
                      role="separator"
                    />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      disabled={loggingOut}
                      className="group flex w-full items-center justify-between rounded-[14px] border border-transparent px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-danger-text)] transition-all duration-150 hover:border-[var(--status-danger-border)] hover:bg-[var(--status-danger-bg)] disabled:opacity-50"
                    >
                      <span>{loggingOut ? 'Keluar...' : 'Keluar'}</span>
                      <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className={`inline-flex h-9 items-center justify-center rounded-full border px-4 text-[11px] font-semibold uppercase tracking-[0.14em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                  darkHeroOverlay
                    ? 'border-white/30 bg-white/10 text-white hover:bg-white/20'
                    : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                Masuk
              </Link>
              <Link
                href="/register"
                className="inline-flex h-9 items-center justify-center rounded-full bg-[var(--accent-primary)] px-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                Daftar
              </Link>
            </div>
          )}
        </div>

        {/* Mobile actions */}
        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isLight ? 'Aktifkan mode gelap' : 'Aktifkan mode terang'}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition ${
              darkHeroOverlay
                ? 'border-white/25 bg-white/10 text-white'
                : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
            }`}
          >
            {isLight ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
            aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
              darkHeroOverlay
                ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
            }`}
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile frosted glass dropdown */}
      {mobileOpen && (
        <div
          id="mobile-nav-menu"
          className="tix-popover-glass border-b border-[var(--border-default)] px-4 py-4 text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-xl md:hidden"
        >
          <div className="mb-3 flex items-center justify-between border-b border-[var(--border-default)] pb-2 text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
              {clock || '--:--'}
            </span>
            <span className="uppercase tracking-[0.14em]">Menu Navigasi</span>
          </div>

          <nav aria-label="Navigasi mobile" className="flex flex-col gap-1">
            {navLinks.map((link) => {
              const Icon = link.icon;
              const isActive =
                link.href === '/'
                  ? pathname === '/' || pathname.startsWith('/events/')
                  : pathname.startsWith(link.href);

              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() =>
                    link.href === '/' ? handleGoHome() : setMobileOpen(false)
                  }
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex min-h-[44px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] transition ${
                    isActive
                      ? 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${
                      isActive ? 'text-[var(--accent-primary-ink)]' : 'text-current'
                    }`}
                    aria-hidden="true"
                  />
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-4 border-t border-[var(--border-default)] pt-4">
            {isLoading ? (
              <div className="h-11 w-full animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
            ) : user ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {user.name}
                    </p>
                    <p className="truncate text-xs text-[var(--text-secondary)]">
                      {user.email}
                    </p>
                  </div>
                  <RoleBadge role={user.role} />
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--status-danger-text)] transition disabled:opacity-60"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  {loggingOut ? 'Keluar...' : 'Keluar'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
                >
                  Masuk
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
                >
                  Daftar
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
