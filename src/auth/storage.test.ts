import * as SecureStore from 'expo-secure-store';
import type { Session } from '../api/types';
import { memory } from '../testing/secureStoreMock';
import {
  deleteToken,
  loadLastEndpoint,
  loadServers,
  loadToken,
  saveActiveServer,
  saveLastEndpoint,
  saveServers,
  saveToken,
} from './storage';

jest.mock(
  'expo-secure-store',
  () =>
    jest.requireActual<typeof import('../testing/secureStoreMock')>('../testing/secureStoreMock')
      .secureStoreMock,
);

const session: Session = {
  baseUrl: 'https://portainer.lan',
  mode: 'jwt',
  token: 'secret-token',
  username: 'admin',
};

beforeEach(() => memory.clear());

describe('servers', () => {
  const lan = { baseUrl: 'https://portainer.lan', mode: 'apiKey' as const };
  const cloud = { baseUrl: 'https://portainer.example.com', mode: 'jwt' as const, username: 'me' };

  it('starts empty', async () => {
    await expect(loadServers()).resolves.toEqual({ servers: [], active: null });
  });

  it('round-trips the list and the active server, never a token', async () => {
    await saveServers([lan, cloud]);
    await saveActiveServer(cloud.baseUrl);
    await saveToken(cloud.baseUrl, 'secret-token');
    await expect(loadServers()).resolves.toEqual({ servers: [lan, cloud], active: cloud.baseUrl });
    expect(memory.get('portainer.servers')).not.toContain('secret-token');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('portainer.servers', expect.any(String), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  });

  it('forgets an active server that is no longer in the list', async () => {
    await saveServers([lan]);
    await saveActiveServer(cloud.baseUrl);
    await expect(loadServers()).resolves.toEqual({ servers: [lan], active: null });
    await saveActiveServer(null);
    expect(memory.has('portainer.activeServer')).toBe(false);
  });

  it('survives an unreadable list', async () => {
    memory.set('portainer.servers', '{not json');
    await expect(loadServers()).resolves.toEqual({ servers: [], active: null });
  });
});

describe('tokens', () => {
  it('keeps one per server, restricted to this device', async () => {
    await saveToken('https://a.lan', 'ptr_a');
    await saveToken('https://b.lan', 'ptr_b');
    await expect(loadToken('https://a.lan')).resolves.toBe('ptr_a');
    await expect(loadToken('https://b.lan')).resolves.toBe('ptr_b');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      expect.stringMatching(/^portainer\.token\./),
      'ptr_a',
      { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
    );
    await deleteToken('https://a.lan');
    await expect(loadToken('https://a.lan')).resolves.toBeNull();
    await expect(loadToken('https://b.lan')).resolves.toBe('ptr_b');
  });
});

describe('migration from a single session', () => {
  it('turns the session into the active, signed-in server', async () => {
    memory.set('portainer.session', JSON.stringify(session));
    memory.set('portainer.lastLogin', JSON.stringify({ baseUrl: session.baseUrl, mode: 'jwt' }));
    await expect(loadServers()).resolves.toEqual({
      servers: [{ baseUrl: session.baseUrl, mode: 'jwt', username: 'admin' }],
      active: session.baseUrl,
    });
    await expect(loadToken(session.baseUrl)).resolves.toBe('secret-token');
    expect(memory.has('portainer.session')).toBe(false);
    expect(memory.has('portainer.lastLogin')).toBe(false);
  });

  it('keeps the address of a signed-out user, without a token', async () => {
    memory.set(
      'portainer.lastLogin',
      JSON.stringify({ baseUrl: session.baseUrl, mode: 'jwt', username: 'admin' }),
    );
    await expect(loadServers()).resolves.toEqual({
      servers: [{ baseUrl: session.baseUrl, mode: 'jwt', username: 'admin' }],
      active: session.baseUrl,
    });
    await expect(loadToken(session.baseUrl)).resolves.toBeNull();
  });

  it('drops unreadable records', async () => {
    memory.set('portainer.session', '{not json');
    memory.set('portainer.lastLogin', JSON.stringify({ baseUrl: 'x', mode: 'magic' }));
    await expect(loadServers()).resolves.toEqual({ servers: [], active: null });
    expect(memory.has('portainer.session')).toBe(false);
    expect(memory.has('portainer.lastLogin')).toBe(false);
  });

  it('runs once, and never duplicates a known server', async () => {
    await saveServers([{ baseUrl: session.baseUrl, mode: 'jwt', label: 'Home' }]);
    memory.set('portainer.session', JSON.stringify(session));
    const { servers } = await loadServers();
    expect(servers).toEqual([{ baseUrl: session.baseUrl, mode: 'jwt', label: 'Home' }]);
    await saveActiveServer(null);
    await expect(loadServers()).resolves.toEqual({ servers, active: null });
  });
});

describe('last endpoint', () => {
  const lan = 'https://portainer.lan';
  const cloud = 'https://portainer.example.com';

  it('round-trips and survives a sign-out', async () => {
    await saveLastEndpoint(lan, 3);
    await deleteToken(lan);
    await expect(loadLastEndpoint(lan)).resolves.toBe(3);
  });

  it('keeps one environment per instance', async () => {
    await saveLastEndpoint(lan, 3);
    await saveLastEndpoint(cloud, 8);
    await expect(loadLastEndpoint(lan)).resolves.toBe(3);
    await expect(loadLastEndpoint(cloud)).resolves.toBe(8);
    await expect(loadLastEndpoint('https://other.lan')).resolves.toBeNull();
  });

  it('rejects a malformed record', async () => {
    await saveLastEndpoint(lan, 3);
    const [key] = [...memory.keys()].filter((k) => k.startsWith('portainer.lastEndpoint.'));
    memory.set(key, 'three');
    await expect(loadLastEndpoint(lan)).resolves.toBeNull();
  });

  it('moves the single record of earlier versions under its instance', async () => {
    memory.set('portainer.lastEndpoint', JSON.stringify({ baseUrl: lan, endpointId: 3 }));
    await expect(loadLastEndpoint(cloud)).resolves.toBeNull();
    expect(memory.has('portainer.lastEndpoint')).toBe(false);
    await expect(loadLastEndpoint(lan)).resolves.toBe(3);
  });

  it('lets a newer value win over the record of earlier versions', async () => {
    await saveLastEndpoint(lan, 5);
    memory.set('portainer.lastEndpoint', JSON.stringify({ baseUrl: lan, endpointId: 3 }));
    await expect(loadLastEndpoint(lan)).resolves.toBe(5);
  });

  it('drops an unreadable record of earlier versions', async () => {
    memory.set('portainer.lastEndpoint', JSON.stringify({ baseUrl: 'x', endpointId: '3' }));
    await expect(loadLastEndpoint('x')).resolves.toBeNull();
    expect(memory.has('portainer.lastEndpoint')).toBe(false);
  });
});
