/** Device location (expo-location) and the Kigali service area. */
import * as Location from 'expo-location';
import { Platform } from 'react-native';

import type { LatLng } from './types';

/** Rough bounding box of the City of Kigali; the API does the real check. */
export const KIGALI_BOUNDS = { north: -1.79, south: -2.09, west: 29.97, east: 30.3 };

export const KIGALI_CENTER: LatLng = { lat: -1.9441, lng: 30.0619 };

export const KIGALI_REGION = {
  latitude: KIGALI_CENTER.lat,
  longitude: KIGALI_CENTER.lng,
  latitudeDelta: 0.18,
  longitudeDelta: 0.18,
};

export function isInKigali({ lat, lng }: LatLng): boolean {
  const b = KIGALI_BOUNDS;
  return lat <= b.north && lat >= b.south && lng >= b.west && lng <= b.east;
}

export class LocationDeniedError extends Error {
  constructor() {
    super('location_denied');
    this.name = 'LocationDeniedError';
  }
}

/** Ask for foreground permission and read the current position. */
export async function currentPosition(): Promise<LatLng> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new LocationDeniedError();
  const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { lat: position.coords.latitude, lng: position.coords.longitude };
}

/** An exact point (or, without one, an address) in the phone's maps app: Apple Maps on iOS, Google Maps elsewhere. */
export function mapsUrl(point: LatLng | null | undefined, address?: string | null): string {
  if (point) {
    const { lat, lng } = point;
    return Platform.OS === 'ios'
      ? `https://maps.apple.com/?ll=${lat},${lng}&q=${lat},${lng}`
      : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }
  const q = encodeURIComponent(`${address ?? ''}, Kigali`);
  return Platform.OS === 'ios' ? `https://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`;
}
