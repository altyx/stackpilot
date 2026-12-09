import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { toggleFavorite, type Favorite, type ToggleResult } from '../lib/favorites';
import { loadFavorites, saveFavorites } from './storage';

/**
 * Pending writes, one chain per environment: two quick toggles must reach
 * the keychain in the order they were made, the last list winning.
 */
const writes = new Map<string, Promise<void>>();

/** Under the instance's prefix, like the API's keys (see `queryKeysFor`). */
function favoritesQueryKey(baseUrl: string | null, endpointId: number) {
  return [baseUrl, 'favorites', endpointId] as const;
}

/**
 * Favorites of an environment on the connected instance. Read from the
 * keychain through React Query, so the overview and the container screen
 * share one list and see each other's changes at once.
 */
export function useFavorites(endpointId: number) {
  const { session } = useAuth();
  const baseUrl = session?.baseUrl ?? null;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: favoritesQueryKey(baseUrl, endpointId),
    queryFn: () => loadFavorites(baseUrl ?? '', endpointId),
    enabled: baseUrl !== null,
    // Only this hook writes the value: it never goes stale on its own.
    staleTime: Infinity,
  });

  /**
   * Null while the stored list is still being read: toggling then would
   * overwrite it with a list of one.
   */
  const toggle = useCallback(
    (name: string): ToggleResult | null => {
      if (baseUrl === null) return null;
      const key = favoritesQueryKey(baseUrl, endpointId);
      const current = queryClient.getQueryData<Favorite[]>(key);
      if (!current) return null;
      const result = toggleFavorite(current, name);
      if (result.outcome === 'full') return result;

      queryClient.setQueryData(key, result.favorites);
      const chainKey = `${baseUrl}#${endpointId}`;
      const write = (writes.get(chainKey) ?? Promise.resolve())
        .then(() => saveFavorites(baseUrl, endpointId, result.favorites))
        .catch(() =>
          // The keychain refused: show what it actually holds.
          queryClient.invalidateQueries({ queryKey: key }),
        );
      writes.set(chainKey, write);
      return result;
    },
    [baseUrl, endpointId, queryClient],
  );

  return { favorites: query.data, toggle };
}
