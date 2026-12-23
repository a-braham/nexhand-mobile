import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { ErrorView, LoadingView, Notice } from '@/components/common';
import { EventForm, type EventFormValues } from '@/components/event-form';
import { Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useNow } from '@/lib/clock';
import { eventErrorMessage, eventsApi } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import type { PatchEvent, SaleEvent } from '@/lib/types';

function sameSchedule(a: SaleEvent['schedule'], b: SaleEvent['schedule']): boolean {
  return (
    a.length === b.length &&
    a.every(
      (s, i) =>
        new Date(s.starts_at).getTime() === new Date(b[i].starts_at).getTime() &&
        new Date(s.ends_at).getTime() === new Date(b[i].ends_at).getTime()
    )
  );
}

/**
 * Edit a yard sale (`PATCH /v1/events/{id}`; only changed fields are sent). Published: text and
 * cover any time; the place and schedule only before the first session starts (RSVP'd members are
 * told). Ended, cancelled or removed: `409 not_editable`.
 */
export default function EditYardSaleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const [event, setEvent] = useState<SaleEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useNow(true, 30_000);

  const load = useCallback(async () => {
    try {
      setEvent(await eventsApi.get(id));
      setError(null);
    } catch (e) {
      setError(eventErrorMessage(t, e));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (!event) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const started = event.status === 'published' && new Date(event.starts_at).getTime() <= now;

  const save = async (values: EventFormValues) => {
    const patch: PatchEvent = {};
    if (values.title !== event.title) patch.title = values.title;
    if (values.description !== event.description) patch.description = values.description;
    if (values.cover_url !== (event.cover_url ?? null)) patch.cover_url = values.cover_url;
    if (!started) {
      if (values.address !== (event.address ?? '')) patch.address = values.address;
      if (!event.location || values.location.lat !== event.location.lat || values.location.lng !== event.location.lng) {
        patch.location = values.location;
      }
      if (!sameSchedule(values.schedule, event.schedule)) patch.schedule = values.schedule;
    }
    if (Object.keys(patch).length) await eventsApi.update(event.id, patch);
    router.back();
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {event.status === 'published' && event.rsvp_count > 0 && !started ? (
        <Notice tone="info">
          <Label>{t('yardSale.form.changeNotifies', { count: event.rsvp_count })}</Label>
        </Notice>
      ) : null}
      <EventForm initial={event} lockPlace={started} submitLabel={t('profile.save')} onSubmit={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
});
