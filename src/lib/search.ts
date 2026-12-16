/**
 * Meilisearch client for public browsing (SPEC.md §7.5). Frontends query the
 * search index directly with a search-only key; Postgres is only hit (via the
 * API) at add-to-cart and checkout. Not used by any screen in M0.
 */
import { Meilisearch } from 'meilisearch';

import { MEILI_HOST, MEILI_SEARCH_KEY } from './config';

export const search = new Meilisearch({ host: MEILI_HOST, apiKey: MEILI_SEARCH_KEY });

export const INDEXES = {
  items: 'items',
  events: 'events',
  storefronts: 'storefronts',
} as const;

export type ItemCondition = 'new' | 'like_new' | 'good' | 'fair' | 'for_parts';
export type EventType = 'yard_sale' | 'pop_up' | 'market';

/** Document in the `items` index (denormalised; public fields only). */
export type ItemDocument = {
  id: string;
  title: string;
  description: string;
  /** Category path, e.g. ["home", "home/appliances"]. */
  category: string[];
  condition: ItemCondition;
  price_rwf: number;
  original_price_rwf: number | null;
  negotiable: boolean;
  quantity_available: number;
  photos: { url: string; w: number; h: number }[];
  /** Always the jittered public location, never the exact one. */
  _geo: { lat: number; lng: number };
  sector: string;
  district: string;
  event: { id: string; type: EventType; title: string; starts_at: number } | null;
  seller: {
    id: string;
    name: string;
    verified: boolean;
    rating: number | null;
    completed_sales: number;
    storefront_slug: string | null;
  };
  boost_score: number;
  /** Unix seconds. */
  created_at: number;
};

export function itemsIndex() {
  return search.index<ItemDocument>(INDEXES.items);
}
