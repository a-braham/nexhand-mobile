/** Client-side clustering of map pins with supercluster (SPEC.md §7.5). */
import Supercluster from 'supercluster';

import type { BoundingBox, ItemDocument } from './search';

export type PinProps = { id: string; price: number; title: string };
export type ClusterProps = { cluster: true; cluster_id: number; point_count: number };

export type MapPoint =
  | { kind: 'item'; key: string; lat: number; lng: number; item: PinProps }
  | { kind: 'cluster'; key: string; lat: number; lng: number; count: number; clusterId: number };

export type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

export function buildIndex(items: Pick<ItemDocument, 'id' | 'price_rwf' | 'title' | '_geo'>[]) {
  const index = new Supercluster<PinProps, Record<string, unknown>>({ radius: 60, maxZoom: 17 });
  index.load(
    items.map((item) => ({
      type: 'Feature' as const,
      properties: { id: item.id, price: item.price_rwf, title: item.title },
      geometry: { type: 'Point' as const, coordinates: [item._geo.lng, item._geo.lat] },
    }))
  );
  return index;
}

export function regionToBox(region: Region): BoundingBox {
  return {
    north: region.latitude + region.latitudeDelta / 2,
    south: region.latitude - region.latitudeDelta / 2,
    east: region.longitude + region.longitudeDelta / 2,
    west: region.longitude - region.longitudeDelta / 2,
  };
}

export function regionToZoom(region: Region): number {
  return Math.max(0, Math.min(20, Math.round(Math.log2(360 / Math.max(region.longitudeDelta, 1e-6)))));
}

export function zoomToDelta(zoom: number): number {
  return 360 / 2 ** zoom;
}

export function clustersFor(index: Supercluster<PinProps, Record<string, unknown>>, region: Region): MapPoint[] {
  const box = regionToBox(region);
  return index.getClusters([box.west, box.south, box.east, box.north], regionToZoom(region)).map((feature) => {
    const [lng, lat] = feature.geometry.coordinates;
    const props = feature.properties as PinProps | (ClusterProps & Record<string, unknown>);
    if ('cluster' in props && props.cluster) {
      return {
        kind: 'cluster',
        key: `c-${props.cluster_id}`,
        lat,
        lng,
        count: props.point_count,
        clusterId: props.cluster_id,
      };
    }
    const item = props as PinProps;
    return { kind: 'item', key: item.id, lat, lng, item };
  });
}
