'use client';

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  CinematicEventDetail,
  DetailMode,
  DetailTab,
} from '@/components/CinematicEventDetail';
import { DetailSkeleton, EmptyState, ErrorBanner } from '@/components/StateViews';
import { ApiError, eventsApi } from '@/lib/api';
import type { EventItem } from '@/types/api';

export default function EventDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const eventId = params?.id;

  const [event, setEvent] = useState<EventItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<DetailMode>('split');
  const [activeTab, setActiveTab] = useState<DetailTab>('tiers');

  const loadEvent = useCallback(async () => {
    if (!eventId) {
      return;
    }
    setError(null);
    try {
      const data = await eventsApi.getById(eventId);
      setEvent(data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Gagal memuat detail event. Silakan coba lagi.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    void loadEvent();
  }, [loadEvent]);

  if (isLoading) {
    return <DetailSkeleton />;
  }

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 pb-12 pt-28 sm:px-6">
        <ErrorBanner
          title="Event Tidak Dapat Dimuat"
          message={error}
          onRetry={() => {
            setIsLoading(true);
            void loadEvent();
          }}
        />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="mx-auto max-w-2xl px-4 pb-12 pt-28 sm:px-6">
        <EmptyState
          title="Event Tidak Ditemukan"
          description="Event yang Anda cari tidak tersedia atau telah dihapus."
          actionLabel="Kembali ke Katalog"
          actionHref="/"
        />
      </div>
    );
  }

  return (
    <CinematicEventDetail
      event={event}
      mode={mode}
      activeTab={activeTab}
      onChangeMode={setMode}
      onChangeTab={setActiveTab}
      onBack={() => router.push('/')}
      onRefreshEvent={loadEvent}
    />
  );
}
