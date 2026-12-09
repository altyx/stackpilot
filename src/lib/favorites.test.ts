import { makeContainer } from '../testing/fixtures';
import {
  MAX_FAVORITES,
  isFavorite,
  resolveFavorites,
  sanitizeFavorites,
  toggleFavorite,
  type Favorite,
} from './favorites';

const fav = (name: string): Favorite => ({ kind: 'container', name });

describe('toggleFavorite', () => {
  it('adds a container, then removes it', () => {
    const added = toggleFavorite([], 'web');
    expect(added).toEqual({ outcome: 'added', favorites: [fav('web')] });
    if (added.outcome === 'full') throw new Error('unexpected');
    expect(toggleFavorite(added.favorites, 'web')).toEqual({ outcome: 'removed', favorites: [] });
  });

  it('refuses a new favorite when full, without dropping another', () => {
    const full = Array.from({ length: MAX_FAVORITES }, (_, i) => fav(`c${i}`));
    expect(toggleFavorite(full, 'web')).toEqual({ outcome: 'full' });
    // Removing still works at the limit.
    expect(toggleFavorite(full, 'c0').outcome).toBe('removed');
  });
});

describe('sanitizeFavorites', () => {
  it('keeps well-formed entries, once each and within the limit', () => {
    const stored = [
      fav('web'),
      fav('web'),
      { kind: 'stack', name: 'blog' },
      { kind: 'container', name: '' },
      { kind: 'container', name: 3 },
      null,
      ...Array.from({ length: MAX_FAVORITES + 2 }, (_, i) => fav(`c${i}`)),
    ];
    const favorites = sanitizeFavorites(stored);
    expect(favorites).toHaveLength(MAX_FAVORITES);
    expect(favorites[0]).toEqual(fav('web'));
    expect(isFavorite(favorites, 'blog')).toBe(false);
  });

  it('reads anything but an array as no favorite', () => {
    expect(sanitizeFavorites({ name: 'web' })).toEqual([]);
  });
});

describe('resolveFavorites', () => {
  it('matches containers by name, keeping the missing ones, sorted', () => {
    const web = makeContainer({ Id: 'new-id', Names: ['/web'] });
    expect(resolveFavorites([fav('web'), fav('db')], [web])).toEqual([
      { name: 'db', container: null },
      { name: 'web', container: web },
    ]);
  });
});
