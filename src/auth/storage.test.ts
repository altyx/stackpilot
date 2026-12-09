import * as SecureStore from 'expo-secure-store';
import type { Session } from '../api/types';
import { memory } from '../testing/secureStoreMock';
import {
  clearSession,
  loadLastEndpoint,
  loadLastLogin,
  loadSession,
  saveLastEndpoint,
  saveSession,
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

describe('session', () => {
  it('round-trips through the keychain, restricted to this device', async () => {
    await saveSession(session);
    await expect(loadSession()).resolves.toEqual(session);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('portainer.session', expect.any(String), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  });

  it('is null when nothing, or something unreadable, is stored', async () => {
    await expect(loadSession()).resolves.toBeNull();
    memory.set('portainer.session', '{not json');
    await expect(loadSession()).resolves.toBeNull();
    memory.set('portainer.session', JSON.stringify({ baseUrl: 'x', mode: 'jwt' }));
    await expect(loadSession()).resolves.toBeNull();
  });
});

describe('last login', () => {
  it('remembers how to sign in again, never the token', async () => {
    await saveSession(session);
    await clearSession();
    await expect(loadSession()).resolves.toBeNull();
    await expect(loadLastLogin()).resolves.toEqual({
      baseUrl: 'https://portainer.lan',
      mode: 'jwt',
      username: 'admin',
    });
    expect(memory.get('portainer.lastLogin')).not.toContain('secret-token');
  });

  it('ignores an unknown auth mode', async () => {
    memory.set('portainer.lastLogin', JSON.stringify({ baseUrl: 'x', mode: 'magic' }));
    await expect(loadLastLogin()).resolves.toBeNull();
  });
});

describe('last endpoint', () => {
  const lan = 'https://portainer.lan';
  const cloud = 'https://portainer.example.com';

  it('round-trips and survives a sign-out', async () => {
    await saveLastEndpoint(lan, 3);
    await clearSession();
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
