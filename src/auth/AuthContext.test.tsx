import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { setUnauthorizedListener } from '../api/client';
import { fetchStatus } from '../api/portainer';
import type { Session } from '../api/types';
import { memory } from '../testing/secureStoreMock';
import { AuthProvider, useAuth } from './AuthContext';
import { loadServers, loadToken } from './storage';

jest.mock(
  'expo-secure-store',
  () =>
    jest.requireActual<typeof import('../testing/secureStoreMock')>('../testing/secureStoreMock')
      .secureStoreMock,
);
jest.mock('../api/portainer', () => ({ fetchStatus: jest.fn() }));
jest.mock('../api/client', () => ({
  ...jest.requireActual<typeof import('../api/client')>('../api/client'),
  setUnauthorizedListener: jest.fn(() => () => undefined),
}));

const lan: Session = { baseUrl: 'https://portainer.lan', mode: 'apiKey', token: 'ptr_lan' };
const cloud: Session = {
  baseUrl: 'https://cloud.example.com',
  mode: 'jwt',
  token: 'jwt_cloud',
  username: 'me',
};

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

async function renderAuth() {
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.isRestoring).toBe(false));
  return hook;
}

/** Reports a 401 for this token, as the API client does. */
function reject(token: string) {
  const listener = jest.mocked(setUnauthorizedListener).mock.calls.at(-1)?.[0];
  act(() => listener?.(token));
}

beforeEach(() => {
  memory.clear();
  queryClient = new QueryClient();
  jest
    .mocked(fetchStatus)
    .mockImplementation((baseUrl) =>
      Promise.resolve({ Version: '2.27', InstanceID: `id-${baseUrl}` }),
    );
});

describe('AuthProvider', () => {
  it('opens each server signed in, and switches between them', async () => {
    const { result } = await renderAuth();
    expect(result.current.session).toBeNull();

    await act(() => result.current.signIn(lan));
    await act(() => result.current.signIn(cloud));
    expect(result.current.session).toEqual(cloud);
    expect(result.current.servers.map((s) => s.baseUrl)).toEqual([lan.baseUrl, cloud.baseUrl]);

    await act(() => result.current.switchServer(lan.baseUrl));
    expect(result.current.session).toEqual(lan);
    await expect(loadServers()).resolves.toMatchObject({ active: lan.baseUrl });
  });

  it('restores every server and the one last opened', async () => {
    const first = await renderAuth();
    await act(() => first.result.current.signIn(lan));
    await act(() => first.result.current.signIn(cloud));
    first.unmount();

    const { result } = await renderAuth();
    expect(result.current.session).toEqual(cloud);
    expect(result.current.servers.every((s) => s.connected)).toBe(true);
  });

  it('signing out of the active server opens the next one signed in', async () => {
    const { result } = await renderAuth();
    await act(() => result.current.signIn(lan));
    await act(() => result.current.signIn(cloud));

    await act(() => result.current.signOut());
    expect(result.current.session).toEqual(lan);
    expect(result.current.servers.find((s) => s.baseUrl === cloud.baseUrl)).toMatchObject({
      connected: false,
      expired: false,
    });
    await expect(loadToken(cloud.baseUrl)).resolves.toBeNull();

    // The last one leaves nothing open, but stays known to pre-fill the form.
    await act(() => result.current.signOut());
    expect(result.current.session).toBeNull();
    expect(result.current.lastLogin).toEqual({
      baseUrl: lan.baseUrl,
      mode: 'apiKey',
      username: undefined,
    });
  });

  it('drops a server’s cached data when signing out of it, and only its own', async () => {
    const { result } = await renderAuth();
    await act(() => result.current.signIn(lan));
    await act(() => result.current.signIn(cloud));
    queryClient.setQueryData([lan.baseUrl, 'endpoints'], ['lan']);
    queryClient.setQueryData([cloud.baseUrl, 'endpoints'], ['cloud']);

    await act(() => result.current.signOut(lan.baseUrl));
    expect(queryClient.getQueryData([lan.baseUrl, 'endpoints'])).toBeUndefined();
    expect(queryClient.getQueryData([cloud.baseUrl, 'endpoints'])).toEqual(['cloud']);
    expect(result.current.session).toEqual(cloud);
  });

  it('a rejected token signs out its server only, without switching', async () => {
    const { result } = await renderAuth();
    await act(() => result.current.signIn(lan));
    await act(() => result.current.signIn(cloud));

    reject(lan.token);
    await waitFor(() =>
      expect(result.current.servers.find((s) => s.baseUrl === lan.baseUrl)).toMatchObject({
        connected: false,
        expired: true,
      }),
    );
    expect(result.current.session).toEqual(cloud);
    expect(result.current.sessionExpired).toBe(false);

    // On the active server, it stays active: the login screen names it.
    reject(cloud.token);
    await waitFor(() => expect(result.current.session).toBeNull());
    expect(result.current.activeBaseUrl).toBe(cloud.baseUrl);
    expect(result.current.sessionExpired).toBe(true);

    reject('ptr_unknown');
    await act(() => result.current.signIn(cloud));
    expect(result.current.sessionExpired).toBe(false);
  });

  it('removes a server and its token, then opens another', async () => {
    const { result } = await renderAuth();
    await act(() => result.current.signIn(lan));
    await act(() => result.current.signIn(cloud));

    await act(() => result.current.removeServer(cloud.baseUrl));
    expect(result.current.servers.map((s) => s.baseUrl)).toEqual([lan.baseUrl]);
    expect(result.current.session).toEqual(lan);
    await expect(loadToken(cloud.baseUrl)).resolves.toBeNull();

    await act(() => result.current.removeServer(lan.baseUrl));
    expect(result.current.servers).toEqual([]);
    expect(result.current.activeBaseUrl).toBeNull();
    await expect(loadServers()).resolves.toEqual({ servers: [], active: null });
  });

  it('names a server, and keeps the name when signing in again', async () => {
    const { result } = await renderAuth();
    await act(() => result.current.signIn(lan));
    await act(() => result.current.renameServer(lan.baseUrl, '  Home lab  '));
    expect(result.current.servers[0].label).toBe('Home lab');

    await act(() => result.current.signIn({ ...lan, token: 'ptr_new' }));
    expect(result.current.servers).toHaveLength(1);
    expect(result.current.servers[0].label).toBe('Home lab');
    await expect(loadToken(lan.baseUrl)).resolves.toBe('ptr_new');

    await act(() => result.current.renameServer(lan.baseUrl, ' '));
    expect(result.current.servers[0].label).toBeUndefined();
  });

  it('learns each server’s instance id, for alerts', async () => {
    const { result } = await renderAuth();
    await act(() => result.current.signIn(lan));
    await waitFor(() => expect(result.current.servers[0].instanceId).toBe(`id-${lan.baseUrl}`));
    await expect(loadServers()).resolves.toMatchObject({
      servers: [{ instanceId: `id-${lan.baseUrl}` }],
    });
  });

  it('refuses a server beyond the limit, but still signs in again to a known one', async () => {
    const { result } = await renderAuth();
    for (let i = 0; i < 10; i += 1) {
      await act(() => result.current.signIn({ ...lan, baseUrl: `https://s${i}.lan` }));
    }
    await expect(result.current.signIn(cloud)).rejects.toThrow('up to 10 servers');
    await act(() => result.current.signIn({ ...lan, baseUrl: 'https://s3.lan', token: 'x' }));
    expect(result.current.session?.baseUrl).toBe('https://s3.lan');
  });
});
