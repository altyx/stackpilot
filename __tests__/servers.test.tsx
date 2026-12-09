import { QueryClient } from '@tanstack/react-query';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { DrawerContentComponentProps } from 'expo-router/drawer';
import { Text } from 'react-native';
import AddServerScreen from '../app/add-server';
import LoginScreen from '../app/login';
import ServersScreen from '../app/servers';
import { fetchStatus, listEndpoints, loginWithApiKey } from '../src/api/portainer';
import { useAuth } from '../src/auth/AuthContext';
import { instanceScope } from '../src/lib/instanceScope';
import type { ServerRecord } from '../src/lib/servers';
import { AppDrawerContent } from '../src/navigation/AppDrawerContent';
import { makeEndpoint } from '../src/testing/fixtures';
import { memory } from '../src/testing/secureStoreMock';
import { createTestLayout } from '../src/testing/TestLayout';

jest.mock(
  'expo-secure-store',
  () =>
    jest.requireActual<typeof import('../src/testing/secureStoreMock')>(
      '../src/testing/secureStoreMock',
    ).secureStoreMock,
);
jest.mock('../src/api/portainer', () => ({
  fetchStatus: jest.fn(),
  listEndpoints: jest.fn(),
  loginWithApiKey: jest.fn(),
  loginWithPassword: jest.fn(),
}));

const LAN = 'https://portainer.lan';
const CLOUD = 'https://cloud.example.com';

let queryClient: QueryClient;

/** Stores servers as `AuthProvider` does; those given a token are signed in. */
function seedServers(servers: (ServerRecord & { token?: string })[], active: string) {
  memory.set(
    'portainer.servers',
    JSON.stringify(servers.map(({ token: _token, ...record }) => record)),
  );
  memory.set('portainer.activeServer', active);
  for (const { baseUrl, token } of servers) {
    if (token) memory.set(`portainer.token.${instanceScope(baseUrl)}`, token);
  }
}

/** Home route: says which server is open, as the real one would open its home. */
function Home() {
  const { session } = useAuth();
  return <Text>Home of {session?.baseUrl ?? 'nobody'}</Text>;
}

const closeDrawer = jest.fn();
function Drawer() {
  return (
    <AppDrawerContent
      {...({ navigation: { closeDrawer } } as unknown as DrawerContentComponentProps)}
    />
  );
}

function renderAt(initialUrl: string) {
  renderRouter(
    {
      _layout: createTestLayout(queryClient, { withHeader: true }),
      index: Home,
      login: LoginScreen,
      servers: ServersScreen,
      'add-server': AddServerScreen,
      drawer: Drawer,
    },
    { initialUrl },
  );
}

beforeEach(() => {
  memory.clear();
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  jest.clearAllMocks();
  jest.mocked(fetchStatus).mockResolvedValue({ Version: '2.27' });
  jest.mocked(listEndpoints).mockResolvedValue([makeEndpoint({ Id: 1 })]);
  seedServers(
    [
      { baseUrl: LAN, mode: 'apiKey', label: 'Home lab', instanceId: 'i-lan', token: 'ptr_lan' },
      { baseUrl: CLOUD, mode: 'apiKey', instanceId: 'i-cloud', token: 'ptr_cloud' },
    ],
    LAN,
  );
});

describe('drawer server switch', () => {
  it('opens another server from the drawer, starting over at its home', async () => {
    renderAt('/drawer');
    fireEvent.press(await screen.findByRole('button', { name: 'Server Home lab. Switch server' }));
    fireEvent.press(await screen.findByRole('button', { name: 'cloud.example.com' }));

    expect(await screen.findByText(`Home of ${CLOUD}`)).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
    expect(closeDrawer).toHaveBeenCalled();
  });

  it('leads to the sign-in form for a server that is signed out', async () => {
    memory.delete(`portainer.token.${instanceScope(CLOUD)}`);
    renderAt('/drawer');
    fireEvent.press(await screen.findByRole('button', { name: 'Server Home lab. Switch server' }));
    fireEvent.press(await screen.findByRole('button', { name: 'cloud.example.com, Signed out' }));

    await waitFor(() => expect(screen).toHavePathname('/add-server'));
    expect(screen.getByDisplayValue(CLOUD)).toBeOnTheScreen();
  });

  it('signing out opens the next server signed in', async () => {
    renderAt('/drawer');
    fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(`Home of ${CLOUD}`)).toBeOnTheScreen();
    expect(memory.has(`portainer.token.${instanceScope(LAN)}`)).toBe(false);
  });
});

describe('servers screen', () => {
  it('lists the servers, the open one marked', async () => {
    renderAt('/servers');
    const lan = await screen.findByRole('button', { name: `Home lab, ${LAN}` });
    expect(lan).toBeSelected();
    expect(screen.getByRole('button', { name: 'cloud.example.com' })).not.toBeSelected();
  });

  it('names a server', async () => {
    renderAt('/servers');
    fireEvent.press(await screen.findByRole('button', { name: 'cloud.example.com' }));
    fireEvent.changeText(await screen.findByPlaceholderText('cloud.example.com'), 'Prod');
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('button', { name: `Prod, ${CLOUD}` })).toBeOnTheScreen();
    expect(memory.get('portainer.servers')).toContain('"label":"Prod"');
  });

  it('removes another server after confirmation, staying put', async () => {
    renderAt('/servers');
    fireEvent.press(await screen.findByRole('button', { name: 'cloud.example.com' }));
    fireEvent.press(await screen.findByRole('button', { name: 'Remove server' }));
    expect(await screen.findByText('Remove cloud.example.com?')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Remove server' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'cloud.example.com' })).toBeNull(),
    );
    expect(screen).toHavePathname('/servers');
    expect(memory.has(`portainer.token.${instanceScope(CLOUD)}`)).toBe(false);
  });

  it('removing the open server opens the next one', async () => {
    renderAt('/servers');
    fireEvent.press(await screen.findByRole('button', { name: `Home lab, ${LAN}` }));
    fireEvent.press(await screen.findByRole('button', { name: 'Remove server' }));
    fireEvent.press(await screen.findByRole('button', { name: 'Remove server' }));

    expect(await screen.findByText(`Home of ${CLOUD}`)).toBeOnTheScreen();
  });
});

describe('add server screen', () => {
  it('signs in to a new server and opens it', async () => {
    jest.mocked(loginWithApiKey).mockResolvedValue({
      baseUrl: 'https://third.lan',
      mode: 'apiKey',
      token: 'ptr_third',
    });
    renderAt('/add-server');
    fireEvent.changeText(
      await screen.findByPlaceholderText('https://portainer.local:9443'),
      'third.lan',
    );
    fireEvent.changeText(screen.getByPlaceholderText('ptr_…'), 'ptr_third');
    fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Home of https://third.lan')).toBeOnTheScreen();
    expect(memory.get('portainer.servers')).toContain('third.lan');
  });

  it('refuses a new server once the list is full, before reaching it', async () => {
    seedServers(
      Array.from({ length: 10 }, (_, i) => ({
        baseUrl: `https://s${i}.lan`,
        mode: 'apiKey' as const,
        instanceId: `i-${i}`,
        token: 'ptr',
      })),
      'https://s0.lan',
    );
    renderAt('/add-server');
    fireEvent.changeText(
      await screen.findByPlaceholderText('https://portainer.local:9443'),
      'eleventh.lan',
    );
    fireEvent.changeText(screen.getByPlaceholderText('ptr_…'), 'ptr_x');
    fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(/keeps up to 10 servers/)).toBeOnTheScreen();
    expect(loginWithApiKey).not.toHaveBeenCalled();
  });
});

describe('login screen with several servers', () => {
  it('names the expired server and offers the others', async () => {
    memory.delete(`portainer.token.${instanceScope(LAN)}`);
    renderAt('/login');
    expect(await screen.findByDisplayValue(LAN)).toBeOnTheScreen();

    fireEvent.press(screen.getByRole('button', { name: 'cloud.example.com' }));
    expect(await screen.findByText(`Home of ${CLOUD}`)).toBeOnTheScreen();
  });
});
