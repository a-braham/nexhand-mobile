import { Stack, useLocalSearchParams } from 'expo-router';

import { HappeningList, type HappeningKind } from '@/components/happening';
import { useI18n } from '@/lib/i18n';

/**
 * Happening: yard sales, pop-ups and markets (Meilisearch `events`), soonest first. `?type=yard_sale|pop_up|market`
 * starts on that kind and `?openNow=1` with the open-now switch on (the Discover banner).
 */
export default function HappeningScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ type?: string; openNow?: string }>();
  const kind: HappeningKind =
    params.type === 'pop_up' || params.type === 'market' || params.type === 'yard_sale' ? params.type : 'all';
  return (
    <>
      <Stack.Screen options={{ title: t('happening.title') }} />
      <HappeningList initialKind={kind} initialOpenNow={params.openNow === '1'} />
    </>
  );
}
