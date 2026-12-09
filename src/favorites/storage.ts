import * as SecureStore from 'expo-secure-store';
import { sanitizeFavorites, type Favorite } from '../lib/favorites';
import { instanceScope } from '../lib/instanceScope';

/**
 * One key per instance and environment: an environment id only makes sense
 * on the instance that assigned it, and each value stays small, whatever the
 * number of environments.
 */
function favoritesKey(baseUrl: string, endpointId: number): string {
  return `favorites.${instanceScope(baseUrl)}.${endpointId}`;
}

/** Kept after signing out, like the last environment viewed. */
export async function saveFavorites(
  baseUrl: string,
  endpointId: number,
  favorites: readonly Favorite[],
): Promise<void> {
  const key = favoritesKey(baseUrl, endpointId);
  if (favorites.length === 0) {
    await SecureStore.deleteItemAsync(key);
    return;
  }
  await SecureStore.setItemAsync(key, JSON.stringify(favorites), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function loadFavorites(baseUrl: string, endpointId: number): Promise<Favorite[]> {
  const raw = await SecureStore.getItemAsync(favoritesKey(baseUrl, endpointId)).catch(() => null);
  if (!raw) return [];
  try {
    return sanitizeFavorites(JSON.parse(raw));
  } catch {
    return [];
  }
}
