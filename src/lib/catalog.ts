/**
 * Reference data that rarely changes (categories, sectors, pricing): fetched once
 * per app session and shared between screens.
 */
import { useCallback, useEffect, useState } from 'react';

import { api } from './api';
import { pricing as pricingApi } from './listings';
import type { Category, ListResponse, Sector } from './types';

function cached<T>(load: () => Promise<T>) {
  let value: T | undefined;
  let pending: Promise<T> | null = null;
  return {
    peek: () => value,
    get(force = false): Promise<T> {
      if (value !== undefined && !force) return Promise.resolve(value);
      if (!pending) {
        pending = load()
          .then((v) => {
            value = v;
            return v;
          })
          .finally(() => {
            pending = null;
          });
      }
      return pending;
    },
  };
}

const categories = cached(async () =>
  (await api.get<ListResponse<Category>>('/v1/categories', { auth: false })).data
);
const sectors = cached(async () =>
  (await api.get<ListResponse<Sector>>('/v1/sectors', { auth: false })).data
);
const pricing = cached(() => pricingApi.get());

export type Loaded<T> = {
  data: T | undefined;
  error: string | null;
  reload: () => Promise<void>;
};

function useCached<T>(source: ReturnType<typeof cached<T>>): Loaded<T> {
  const [data, setData] = useState<T | undefined>(source.peek);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await source.get(true));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [source]);

  useEffect(() => {
    let cancelled = false;
    source.get().then(
      (v) => {
        if (!cancelled) setData(v);
      },
      (e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [source]);

  return { data, error, reload };
}

/** The sector a point is in (what the listing will show); `400 outside_service_area` outside Kigali. */
export function locateSector(lat: number, lng: number): Promise<Sector> {
  return api.get<Sector>(`/v1/sectors/locate?lat=${lat}&lng=${lng}`, { auth: false });
}

export const useCategories = () => useCached(categories);
export const useSectors = () => useCached(sectors);
export const usePricing = () => useCached(pricing);

export function categoryName(category: Category, locale: 'en' | 'rw'): string {
  return locale === 'rw' ? category.name_rw : category.name_en;
}

export function topLevel(all: Category[]): Category[] {
  return all.filter((c) => c.parent_id == null);
}

export function childrenOf(all: Category[], parentId: number): Category[] {
  return all.filter((c) => c.parent_id === parentId);
}
