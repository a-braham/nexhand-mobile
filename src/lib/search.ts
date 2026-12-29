/**
 * Meilisearch client for public browsing (SPEC.md §7.5, API-M1.md "Browsing").
 * The feed, category pages, map and item/seller pages query the search index
 * directly with a search-only key; nothing here calls the API.
 */
import { Meilisearch } from 'meilisearch';

import { MEILI_HOST, MEILI_INDEX_PREFIX, MEILI_SEARCH_KEY } from './config';

export const search = new Meilisearch({ host: MEILI_HOST, apiKey: MEILI_SEARCH_KEY });

export const INDEXES = {
  items: `${MEILI_INDEX_PREFIX}items`,
  events: `${MEILI_INDEX_PREFIX}events`,
  storefronts: `${MEILI_INDEX_PREFIX}storefronts`,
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
    avatar_url?: string | null;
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

// --- Filters → Meilisearch params ------------------------------------------------

/**
 * No "newest" sort on purpose: an explicit `created_at:desc` sort outranks the
 * `boost_score` ranking rule, so boosted items would drop. The default (no sort)
 * already orders by boost, then newest.
 */
export type SortKey = 'recommended' | 'price_asc' | 'price_desc' | 'nearest';

export type NearMe = { lat: number; lng: number; radiusM: number };

export type ItemFilters = {
  /** Category slug ("home" or "home/appliances"). */
  category?: string | null;
  priceMin?: number | null;
  priceMax?: number | null;
  conditions?: ItemCondition[];
  sector?: string | null;
  negotiable?: boolean;
  nearMe?: NearMe | null;
  sort?: SortKey;
};

export const EMPTY_FILTERS: ItemFilters = { sort: 'recommended' };

/** Quote a string for a Meilisearch filter expression. */
export function quote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function buildFilter(filters: ItemFilters, extra: string[] = []): string[] {
  const parts: string[] = [...extra];
  if (filters.category) parts.push(`category = ${quote(filters.category)}`);
  const min = filters.priceMin ?? null;
  const max = filters.priceMax ?? null;
  if (min !== null && max !== null) parts.push(`price_rwf ${min} TO ${max}`);
  else if (min !== null) parts.push(`price_rwf >= ${min}`);
  else if (max !== null) parts.push(`price_rwf <= ${max}`);
  if (filters.conditions?.length) {
    parts.push(`condition IN [${filters.conditions.map(quote).join(', ')}]`);
  }
  if (filters.sector) parts.push(`sector = ${quote(filters.sector)}`);
  if (filters.negotiable) parts.push('negotiable = true');
  if (filters.nearMe) {
    const { lat, lng, radiusM } = filters.nearMe;
    parts.push(`_geoRadius(${lat}, ${lng}, ${Math.round(radiusM)})`);
  }
  return parts;
}

export function buildSort(filters: ItemFilters): string[] | undefined {
  switch (filters.sort) {
    case 'price_asc':
      return ['price_rwf:asc'];
    case 'price_desc':
      return ['price_rwf:desc'];
    case 'nearest':
      return filters.nearMe ? [`_geoPoint(${filters.nearMe.lat}, ${filters.nearMe.lng}):asc`] : undefined;
    default:
      // No explicit sort: the ranking rules put boosted first, then newest.
      return undefined;
  }
}

/** How many filters are set (for the filter button badge). Sort isn't counted. */
export function countFilters(filters: ItemFilters): number {
  let n = 0;
  if (filters.priceMin != null || filters.priceMax != null) n++;
  if (filters.conditions?.length) n++;
  if (filters.sector) n++;
  if (filters.negotiable) n++;
  if (filters.nearMe) n++;
  return n;
}

export type ItemPage = { hits: ItemDocument[]; total: number; offset: number };

export async function searchItems({
  q = '',
  filters = EMPTY_FILTERS,
  extraFilter = [],
  offset = 0,
  limit = 20,
}: {
  q?: string;
  filters?: ItemFilters;
  extraFilter?: string[];
  offset?: number;
  limit?: number;
}): Promise<ItemPage> {
  const res = await itemsIndex().search(q.trim(), {
    filter: buildFilter(filters, extraFilter),
    sort: buildSort(filters),
    offset,
    limit,
  });
  return { hits: res.hits, total: res.estimatedTotalHits ?? res.hits.length, offset };
}

/** Item page: `filter: id = "…"`, limit 1 (API-M1.md). `null` when it isn't public. */
export async function getItemDocument(id: string): Promise<ItemDocument | null> {
  const res = await itemsIndex().search('', { filter: [`id = ${quote(id)}`], limit: 1 });
  return res.hits[0] ?? null;
}

export type BoundingBox = { north: number; south: number; east: number; west: number };

/** Map viewport: `_geoBoundingBox([nLat, eLng], [sLat, wLng])`, up to 500 hits. */
export async function searchItemsInBox(
  box: BoundingBox,
  q: string,
  filters: ItemFilters
): Promise<ItemDocument[]> {
  const geo = `_geoBoundingBox([${box.north}, ${box.east}], [${box.south}, ${box.west}])`;
  const res = await itemsIndex().search(q.trim(), {
    filter: buildFilter({ ...filters, nearMe: null }, [geo]),
    limit: 500,
    attributesToRetrieve: ['id', 'title', 'price_rwf', '_geo', 'photos', 'sector', 'condition', 'event'],
  });
  return res.hits;
}

/** Yard sales, pop-ups and markets in the visible map region that haven't ended (map "Events" layer). */
export async function searchEventsInBox(box: BoundingBox, openNow = false): Promise<EventDocument[]> {
  const now = Math.floor(Date.now() / 1000);
  const filter = [
    `ends_at > ${now}`,
    `_geoBoundingBox([${box.north}, ${box.east}], [${box.south}, ${box.west}])`,
  ];
  if (openNow) filter.push('open_now = true');
  const res = await eventsIndex().search('', { filter, limit: 100 });
  return res.hits;
}

// --- Yard sales (API-M3.md "Search") -------------------------------------------------------

/**
 * Document in the `events` index: published yard sales and pop-ups that haven't ended.
 * Yard sales: `_geo` is the public point (~400 m from the address): draw it as a circle, never a
 * precise pin. Pop-ups (API-M4.md "Search"): `_geo` is the venue itself and `radius_m` is 0.
 */
export type EventDocument = {
  id: string;
  type: EventType;
  title: string;
  description: string;
  cover: { url: string } | null;
  _geo: { lat: number; lng: number };
  radius_m: number;
  sector: string;
  district: string;
  /** Unix seconds. */
  starts_at: number;
  ends_at: number;
  schedule: { starts_at: number; ends_at: number }[];
  open_now: boolean;
  item_count: number;
  preview_photos: string[];
  host: { id: string; name: string; avatar_url?: string | null; verified: boolean };
  /** Pop-ups only. */
  venue: { id: string; name: string; address: string } | null;
  /** Pop-ups: the cheapest table and how many tables are left. Markets: the cheapest stall a month. */
  tables: { from_rwf: number; available: number } | null;
  /** Markets only (API-M5.md "Search"): the weekly rule (without `skip`) and how many vendors. */
  recurrence?: {
    weekdays: number[];
    every_weeks?: number;
    start_time: string;
    end_time: string;
    first_day: string;
    last_day: string;
  } | null;
  vendor_count?: number;
  /** The next session / market day that hasn't ended (all types). */
  next_day?: { starts_at: number; ends_at: number } | null;
  /** `next_day.starts_at` (unix seconds), filterable and sortable; markets sort on it. */
  next_day_at?: number | null;
};

export function eventsIndex() {
  return search.index<EventDocument>(INDEXES.events);
}

export type EventPage = { hits: EventDocument[]; total: number; offset: number };

/**
 * Yard sales, pop-ups or markets still to come or running (`ends_at > now`), soonest first. `type: 'all'`
 * mixes the three (Happening), ordered by their next day.
 */
export async function searchEvents({
  type = 'yard_sale',
  q = '',
  openNow = false,
  nearMe = null,
  offset = 0,
  limit = 20,
}: {
  type?: EventType | 'all';
  q?: string;
  openNow?: boolean;
  nearMe?: NearMe | null;
  offset?: number;
  limit?: number;
}): Promise<EventPage> {
  const now = Math.floor(Date.now() / 1000);
  const filter = [`ends_at > ${now}`];
  if (type !== 'all') filter.unshift(`type = ${quote(type)}`);
  if (openNow) filter.push('open_now = true');
  if (nearMe) filter.push(`_geoRadius(${nearMe.lat}, ${nearMe.lng}, ${Math.round(nearMe.radiusM)})`);
  const res = await eventsIndex().search(q.trim(), {
    filter,
    // Markets run for months: order them by their next market day, not their first.
    sort: [type === 'market' || type === 'all' ? 'next_day_at:asc' : 'starts_at:asc'],
    offset,
    limit,
  });
  return { hits: res.hits, total: res.estimatedTotalHits ?? res.hits.length, offset };
}

/** Items at one yard sale (`event.id = "…"`), for the yard sale page. */
export function eventItemsFilter(eventId: string): string[] {
  return [`event.id = ${quote(eventId)}`];
}

// --- Distances (Discover cards, the open-now banner, Happening) -------------------

/** Great-circle distance in km between two points. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** "2.1 km" (EN) / "km 2,1" (RW: unit first, decimal comma; COPY-RW §5.2). */
export function formatKm(km: number, locale: 'en' | 'rw'): string {
  const value = km < 10 ? (Math.round(km * 10) / 10).toFixed(1) : String(Math.round(km));
  return locale === 'rw' ? `km ${value.replace('.', ',')}` : `${value} km`;
}
