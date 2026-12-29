import { router } from 'expo-router';
import { useState } from 'react';

import { YardSaleSuggestionCard } from '@/components/event-bits';
import { ItemForm } from '@/components/item-form';
import { Button, Label, Screen } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { listings } from '@/lib/listings';

/**
 * Post an item (SPEC.md §5.1), from the Sell menu. Saves a draft, then the listing screen quotes the fee and
 * publishes. Signed-in only.
 */
export default function PostScreen() {
  const { t } = useI18n();
  const [formKey, setFormKey] = useState(0);
  return (
    <Screen scroll>
      <Label variant="muted">{t('sell.intro')}</Label>
      <YardSaleSuggestionCard />
      <Button variant="link" title={t('sell.hostYardSale')} onPress={() => router.push('/my-yard-sales')} />
      <ItemForm
        key={formKey}
        submitLabel={t('sell.saveDraft')}
        onSubmit={async (values) => {
          const item = await listings.create(values);
          setFormKey((k) => k + 1);
          router.replace({ pathname: '/listings/[id]', params: { id: item.id } });
        }}
      />
    </Screen>
  );
}
