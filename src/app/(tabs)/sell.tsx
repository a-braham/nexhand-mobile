import { router } from 'expo-router';
import { useState } from 'react';

import { YardSaleSuggestionCard } from '@/components/event-bits';
import { ItemForm } from '@/components/item-form';
import { LoginPrompt } from '@/components/login-prompt';
import { Button, Label, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { listings } from '@/lib/listings';

/** Sell: post an item (SPEC.md §5.1). Saves a draft, then the listing screen quotes the fee and publishes. */
export default function SellScreen() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [formKey, setFormKey] = useState(0);
  if (!user) {
    return <LoginPrompt icon="camera-outline" title={t('sell.heading')} body={t('auth.toSell')} />;
  }
  return (
    <Screen scroll>
      <Label variant="title">{t('sell.heading')}</Label>
      <Label variant="muted">{t('sell.intro')}</Label>
      <YardSaleSuggestionCard />
      <Button variant="link" title={t('sell.hostYardSale')} onPress={() => router.push('/my-yard-sales')} />
      <ItemForm
        key={formKey}
        submitLabel={t('sell.saveDraft')}
        onSubmit={async (values) => {
          const item = await listings.create(values);
          setFormKey((k) => k + 1);
          router.push({ pathname: '/listings/[id]', params: { id: item.id } });
        }}
      />
    </Screen>
  );
}
