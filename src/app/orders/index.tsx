import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Segmented } from '@/components/common';
import { OrdersList } from '@/components/orders-list';
import { useI18n } from '@/lib/i18n';
import type { OrderRole } from '@/lib/types';

/** My orders: Buying / Selling, open / done (newest first, cursor). Also on the Orders & Chat tab. */
export default function OrdersScreen() {
  const params = useLocalSearchParams<{ role?: string }>();
  const { t } = useI18n();
  const [role, setRole] = useState<OrderRole>(params.role === 'seller' ? 'seller' : 'buyer');
  return (
    <OrdersList
      key={role}
      role={role}
      header={
        <Segmented<OrderRole>
          value={role}
          onChange={setRole}
          options={[
            { value: 'buyer', label: t('orders.buying') },
            { value: 'seller', label: t('orders.selling') },
          ]}
        />
      }
    />
  );
}
