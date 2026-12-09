import { memory } from '../testing/secureStoreMock';
import { loadFavorites, saveFavorites } from './storage';

jest.mock(
  'expo-secure-store',
  () =>
    jest.requireActual<typeof import('../testing/secureStoreMock')>('../testing/secureStoreMock')
      .secureStoreMock,
);

const lan = 'https://portainer.lan';
const cloud = 'https://portainer.example.com';

beforeEach(() => memory.clear());

describe('favorites storage', () => {
  it('keeps a list per instance and environment', async () => {
    await saveFavorites(lan, 1, [{ kind: 'container', name: 'web' }]);
    await saveFavorites(cloud, 1, [{ kind: 'container', name: 'db' }]);
    await expect(loadFavorites(lan, 1)).resolves.toEqual([{ kind: 'container', name: 'web' }]);
    await expect(loadFavorites(cloud, 1)).resolves.toEqual([{ kind: 'container', name: 'db' }]);
    await expect(loadFavorites(lan, 2)).resolves.toEqual([]);
  });

  it('deletes the key once the list is empty', async () => {
    await saveFavorites(lan, 1, [{ kind: 'container', name: 'web' }]);
    await saveFavorites(lan, 1, []);
    expect(memory.size).toBe(0);
  });

  it('reads an unreadable value as no favorite', async () => {
    await saveFavorites(lan, 1, [{ kind: 'container', name: 'web' }]);
    const [key] = [...memory.keys()];
    memory.set(key, '{not json');
    await expect(loadFavorites(lan, 1)).resolves.toEqual([]);
  });
});
