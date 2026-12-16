/** Web has no push (Expo push is iOS / Android only); the in-app list and realtime still work. */
export async function registerForPush(): Promise<void> {}

export async function unregisterPush(): Promise<void> {}

export function usePushNavigation(enabled: boolean): void {
  void enabled;
}
