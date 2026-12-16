/**
 * Browsing state shared by Discover, category pages, the Map tab and the filters
 * sheet: the search text and the filters (SPEC.md §4: "same filters" on the map).
 */
import { createContext, ReactNode, useContext, useMemo, useState } from 'react';

import { EMPTY_FILTERS, type ItemFilters } from './search';

type BrowseState = {
  q: string;
  setQ: (q: string) => void;
  filters: ItemFilters;
  setFilters: (filters: ItemFilters) => void;
  resetFilters: () => void;
};

const BrowseContext = createContext<BrowseState | null>(null);

export function BrowseProvider({ children }: { children: ReactNode }) {
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<ItemFilters>(EMPTY_FILTERS);
  const value = useMemo(
    () => ({ q, setQ, filters, setFilters, resetFilters: () => setFilters(EMPTY_FILTERS) }),
    [q, filters]
  );
  return <BrowseContext.Provider value={value}>{children}</BrowseContext.Provider>;
}

export function useBrowse() {
  const context = useContext(BrowseContext);
  if (!context) throw new Error('useBrowse must be used inside BrowseProvider');
  return context;
}
