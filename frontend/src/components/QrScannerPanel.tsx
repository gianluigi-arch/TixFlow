'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Keyboard, Loader2, ScanLine } from 'lucide-react';

interface QrScannerPanelProps {
  onValidateCode: (ticketCode: string) => Promise<void>;
  isValidating: boolean;
}

const READER_ELEMENT_ID = 'tixflow-qr-reader';

export function QrScannerPanel({
  onValidateCode,
  isValidating,
}: QrScannerPanelProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');

  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
  } | null>(null);
  const mountedRef = useRef(true);
  const startSeqRef = useRef(0);
  const startingRef = useRef(false);
  const activeRef = useRef(false);
  const busyScanRef = useRef(false);
  const lastScannedRef = useRef<{ code: string; at: number } | null>(null);

  const safeCleanupInstance = useCallback(
    async (instance: { stop: () => Promise<void>; clear: () => void } | null) => {
      if (!instance) return;
      try {
        await instance.stop();
      } catch {
        // Ignore stop error if stream already ended
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear error
      }
    },
    [],
  );

  const stopCamera = useCallback(async () => {
    startSeqRef.current += 1;
    startingRef.current = false;
    activeRef.current = false;
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (mountedRef.current) {
      setCameraActive(false);
      setCameraStarting(false);
    }
    await safeCleanupInstance(instance);
  }, [safeCleanupInstance]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      startingRef.current = false;
      activeRef.current = false;
      startSeqRef.current += 1;
      const instance = scannerRef.current;
      scannerRef.current = null;
      void safeCleanupInstance(instance);
    };
  }, [safeCleanupInstance]);

  const startCamera = async () => {
    if (startingRef.current || activeRef.current) return;
    startingRef.current = true;
    const seq = ++startSeqRef.current;
    setCameraError(null);
    setCameraStarting(true);

    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      if (!mountedRef.current || seq !== startSeqRef.current) {
        return;
      }

      const scanner = new Html5Qrcode(READER_ELEMENT_ID);
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            const side = Math.max(
              50,
              Math.min(240, Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.72)),
            );
            return { width: side, height: side };
          },
        },
        async (decodedText) => {
          const code = decodedText.trim();
          if (!code || busyScanRef.current || !mountedRef.current) {
            return;
          }

          const now = Date.now();
          if (
            lastScannedRef.current &&
            lastScannedRef.current.code === code &&
            now - lastScannedRef.current.at < 2500
          ) {
            return;
          }

          busyScanRef.current = true;
          lastScannedRef.current = { code, at: now };
          setManualCode(code);

          try {
            await onValidateCode(code);
          } finally {
            window.setTimeout(() => {
              busyScanRef.current = false;
            }, 1200);
          }
        },
        () => {
          // Ignore per-frame decode misses while scanning
        },
      );

      if (!mountedRef.current || seq !== startSeqRef.current) {
        scannerRef.current = null;
        await safeCleanupInstance(scanner);
        return;
      }

      activeRef.current = true;
      setCameraActive(true);
    } catch (err) {
      if (!mountedRef.current || seq !== startSeqRef.current) {
        return;
      }
      await stopCamera();
      if (!mountedRef.current) return;
      const message =
        err instanceof Error
          ? err.message
          : 'Kamera tidak dapat diakses. Pastikan izin kamera diberikan atau gunakan input manual.';
      setCameraError(
        `Gagal mengaktifkan kamera: ${message}. Anda tetap dapat memvalidasi tiket lewat input UUID manual di bawah.`,
      );
    } finally {
      if (seq === startSeqRef.current) {
        startingRef.current = false;
        if (mountedRef.current) {
          setCameraStarting(false);
        }
      }
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed || isValidating) {
      return;
    }
    await onValidateCode(trimmed);
  };

  return (
    <div className="space-y-6">
      {/* Camera Scanner Card */}
      <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
              <ScanLine className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold uppercase tracking-[0.12em] text-[var(--text-primary)]">
                Pemindai Kamera QR
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Arahkan kamera ke QR Code peserta untuk check-in otomatis.
              </p>
            </div>
          </div>

          {!cameraActive ? (
            <button
              type="button"
              onClick={() => void startCamera()}
              disabled={cameraStarting}
              className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--surface-ink)] px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--surface-ink-text)] transition hover:bg-[var(--surface-ink-hover)] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] sm:w-auto"
            >
              {cameraStarting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Menghubungkan...
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  Mulai Kamera
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void stopCamera()}
              className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-2 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--status-danger-text)] transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] sm:w-auto"
            >
              <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
              Hentikan Kamera
            </button>
          )}
        </div>

        {cameraError && (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3.5 text-xs text-[var(--status-warning-text)]"
          >
            {cameraError}
          </div>
        )}

        <div className="keep-dark relative mt-4 flex aspect-square max-h-[300px] w-full items-center justify-center overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[#121110] sm:aspect-video sm:max-h-[340px]">
          {/* Subtle HUD scanner corner markers */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3 z-10 h-4 w-4 border-l-2 border-t-2 border-[#6366F1]/80"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-3 z-10 h-4 w-4 border-r-2 border-t-2 border-[#6366F1]/80"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 left-3 z-10 h-4 w-4 border-b-2 border-l-2 border-[#6366F1]/80"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 right-3 z-10 h-4 w-4 border-b-2 border-r-2 border-[#6366F1]/80"
          />

          <div id={READER_ELEMENT_ID} className="w-full" />
          {!cameraActive && !cameraStarting && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#121110] px-6 text-center text-[#B8B2A8]">
              <Camera className="mb-2.5 h-8 w-8 text-[#8A837A]" aria-hidden="true" />
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#F3EEE8]">
                Kamera Belum Aktif
              </p>
              <p className="mt-1 text-xs text-[#8A837A]">
                Tekan &ldquo;Mulai Kamera&rdquo; di atas atau masukkan kode UUID secara manual.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Manual UUID Check-in Card */}
      <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
            <Keyboard className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-bold uppercase tracking-[0.12em] text-[var(--text-primary)]">
              Input Manual Kode Tiket (UUID)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Alternatif cepat jika kamera tidak tersedia atau QR sulit terbaca.
            </p>
          </div>
        </div>

        <form onSubmit={handleManualSubmit} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <div className="flex-1">
            <label htmlFor="manual-ticket-code" className="sr-only">
              Kode Tiket (UUID)
            </label>
            <input
              id="manual-ticket-code"
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Tempel kode UUID tiket (mis. c035c744-...)"
              required
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 py-2 font-mono text-sm text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={isValidating || !manualCode.trim()}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            {isValidating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Memvalidasi...
              </>
            ) : (
              'Validasi Tiket'
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
