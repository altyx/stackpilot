import type { ContainerSummary } from '../api/types';
import { containerName } from './format';

/**
 * Most favorites an environment keeps: beyond that, the overview section
 * would turn into a second container list.
 */
export const MAX_FAVORITES = 10;

/**
 * A favorite names its container rather than holding its id: the id changes
 * every time the container is recreated (redeploy, image update), the name
 * stays. `kind` leaves room for other targets, such as stacks.
 */
export interface Favorite {
  kind: 'container';
  name: string;
}

export function isFavorite(favorites: readonly Favorite[], name: string): boolean {
  return favorites.some((favorite) => favorite.kind === 'container' && favorite.name === name);
}

export type ToggleResult =
  { outcome: 'added' | 'removed'; favorites: Favorite[] } | { outcome: 'full' };

/** Adds or removes a container; never pushes another one out when full. */
export function toggleFavorite(favorites: readonly Favorite[], name: string): ToggleResult {
  if (isFavorite(favorites, name)) {
    return {
      outcome: 'removed',
      favorites: favorites.filter((f) => !(f.kind === 'container' && f.name === name)),
    };
  }
  if (favorites.length >= MAX_FAVORITES) return { outcome: 'full' };
  return { outcome: 'added', favorites: [...favorites, { kind: 'container', name }] };
}

/**
 * Keeps the well-formed entries of a stored value, once each and within the
 * limit: a value written by another version must not break the overview.
 */
export function sanitizeFavorites(value: unknown): Favorite[] {
  if (!Array.isArray(value)) return [];
  const favorites: Favorite[] = [];
  for (const item of value as unknown[]) {
    if (favorites.length >= MAX_FAVORITES) break;
    if (typeof item !== 'object' || item === null) continue;
    const { kind, name } = item as { kind?: unknown; name?: unknown };
    if (kind !== 'container' || typeof name !== 'string' || !name) continue;
    if (!isFavorite(favorites, name)) favorites.push({ kind, name });
  }
  return favorites;
}

export interface FavoriteEntry {
  name: string;
  /** null when no container carries this name on the environment anymore. */
  container: ContainerSummary | null;
}

/**
 * Matches favorites with the environment's containers, by name. A favorite
 * without a container stays listed: a container gone missing is precisely
 * what its owner wants to notice.
 */
export function resolveFavorites(
  favorites: readonly Favorite[],
  containers: readonly ContainerSummary[],
): FavoriteEntry[] {
  const byName = new Map(containers.map((c) => [containerName(c), c] as const));
  return favorites
    .map((favorite) => ({ name: favorite.name, container: byName.get(favorite.name) ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
