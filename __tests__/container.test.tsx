import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as Clipboard from 'expo-clipboard';
import { Alert, Linking, Share, Text } from 'react-native';
import ContainerDetailScreen from '../app/endpoints/[endpointId]/containers/[containerId]';
import {
  fetchContainerLogs,
  fetchContainerStats,
  fetchImageStatus,
  inspectContainer,
  listEndpoints,
  recreateContainer,
  removeContainer,
  runContainerAction,
} from '../src/api/portainer';
import type { ContainerStatsResponse } from '../src/api/types';
import { makeContainerInspect, makeEndpoint } from '../src/testing/fixtures';
import { loadFavorites, saveFavorites } from '../src/favorites/storage';
import { MAX_FAVORITES } from '../src/lib/favorites';
import { memory } from '../src/testing/secureStoreMock';
import { createTestLayout, seedSession } from '../src/testing/TestLayout';

jest.mock(
  'expo-secure-store',
  () =>
    jest.requireActual<typeof import('../src/testing/secureStoreMock')>(
      '../src/testing/secureStoreMock',
    ).secureStoreMock,
);
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
jest.mock('../src/api/portainer', () => ({
  listEndpoints: jest.fn(),
  inspectContainer: jest.fn(),
  fetchImageStatus: jest.fn(),
  fetchContainerLogs: jest.fn(),
  fetchContainerStats: jest.fn(),
  recreateContainer: jest.fn(),
  runContainerAction: jest.fn(),
  removeContainer: jest.fn(),
}));

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const Layout = createTestLayout(queryClient, { withHeader: true });

const List = () => <Text>Liste</Text>;

async function renderContainer(containerId = 'old') {
  renderRouter(
    {
      _layout: Layout,
      'endpoints/[endpointId]/containers/[containerId]': ContainerDetailScreen,
      '(drawer)/endpoints/[endpointId]/index': List,
    },
    { initialUrl: `/endpoints/1/containers/${containerId}` },
  );
  await screen.findByText('nginx:1.27');
}

beforeEach(() => {
  memory.clear();
  seedSession();
  queryClient.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest
    .mocked(inspectContainer)
    .mockImplementation((_session, _endpointId, id) =>
      Promise.resolve(makeContainerInspect({ Id: id })),
    );
  jest.mocked(listEndpoints).mockResolvedValue([makeEndpoint({ Id: 1 })]);
  jest.mocked(fetchContainerLogs).mockResolvedValue([]);
  jest.mocked(fetchContainerStats).mockResolvedValue(stats(25, 300_000_000));
});

/** A reading where the container used `cpu` % of one core on a 2-core host. */
function stats(cpu: number, memory: number): ContainerStatsResponse {
  return {
    cpu_stats: { cpu_usage: { total_usage: cpu * 20 }, system_cpu_usage: 4_000, online_cpus: 2 },
    precpu_stats: { cpu_usage: { total_usage: 0 }, system_cpu_usage: 0 },
    memory_stats: { usage: memory, limit: 1_000_000_000 },
  };
}

describe('container detail screen', () => {
  it('shows no image status when the environment has no indicator', async () => {
    await renderContainer();
    await waitFor(() => expect(listEndpoints).toHaveBeenCalled());
    expect(fetchImageStatus).not.toHaveBeenCalled();
    expect(screen.queryByText('Image status unknown')).toBeNull();
  });

  it('shows the image status when Portainer provides it', async () => {
    jest
      .mocked(listEndpoints)
      .mockResolvedValue([makeEndpoint({ Id: 1, EnableImageNotification: true })]);
    jest.mocked(fetchImageStatus).mockResolvedValue('outdated');
    await renderContainer();
    expect(await screen.findByText('Image update available')).toBeOnTheScreen();
    expect(fetchImageStatus).toHaveBeenCalledWith(expect.anything(), 1, 'old');
  });

  it('recreates the container with a fresh image after confirmation, then opens it', async () => {
    jest.mocked(recreateContainer).mockResolvedValue(makeContainerInspect({ Id: 'new' }));
    await renderContainer();

    fireEvent.press(screen.getByRole('button', { name: 'Update image' }));
    expect(screen.getByText('Update image?')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() =>
      expect(recreateContainer).toHaveBeenCalledWith(expect.anything(), 1, 'old', true),
    );
    await waitFor(() => expect(screen).toHavePathname('/endpoints/1/containers/new'));
    expect(Alert.alert).toHaveBeenCalledWith('Image updated', expect.stringContaining('web'));
  });

  it('withholds the update from the container running Portainer', async () => {
    jest
      .mocked(inspectContainer)
      .mockResolvedValue(makeContainerInspect({ Id: 'old', IsPortainer: true }));
    await renderContainer();
    expect(screen.queryByRole('button', { name: 'Update image' })).toBeNull();
    expect(screen.getByText(/its own container/)).toBeOnTheScreen();
  });

  function openMenu() {
    fireEvent.press(screen.getByRole('button', { name: 'More actions' }));
  }

  it('keeps rarer actions behind the header menu and kills after confirmation', async () => {
    jest.mocked(runContainerAction).mockResolvedValue(undefined);
    await renderContainer();
    expect(screen.queryByRole('button', { name: 'Kill' })).toBeNull();

    openMenu();
    expect(await screen.findByRole('button', { name: 'Pause' })).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Kill' }));

    expect(await screen.findByText('Kill container?')).toBeOnTheScreen();
    fireEvent.press(screen.getAllByRole('button', { name: 'Kill' }).at(-1)!);
    await waitFor(() =>
      expect(runContainerAction).toHaveBeenCalledWith(expect.anything(), 1, 'old', 'kill'),
    );
  });

  it('removes a running container by forcing it, then returns to the list', async () => {
    jest.mocked(removeContainer).mockResolvedValue(undefined);
    await renderContainer();

    openMenu();
    fireEvent.press(await screen.findByRole('button', { name: 'Delete container' }));
    expect(await screen.findByText(/will be stopped, then deleted/)).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(removeContainer).toHaveBeenCalledWith(expect.anything(), 1, 'old', {
        force: true,
        removeVolumes: false,
      }),
    );
    await waitFor(() => expect(screen).toHavePathname('/endpoints/1'));
  });

  it('offers to take anonymous volumes along when the container has some', async () => {
    jest.mocked(removeContainer).mockResolvedValue(undefined);
    jest.mocked(inspectContainer).mockResolvedValue(
      makeContainerInspect({
        Id: 'old',
        Mounts: [{ Type: 'volume', Source: '/v', Destination: '/data', RW: true }],
      }),
    );
    await renderContainer();

    openMenu();
    fireEvent.press(await screen.findByRole('button', { name: 'Delete container' }));
    fireEvent(
      await screen.findByLabelText('Also delete its anonymous volumes'),
      'valueChange',
      true,
    );
    fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(removeContainer).toHaveBeenCalledWith(expect.anything(), 1, 'old', {
        force: true,
        removeVolumes: true,
      }),
    );
  });

  it('resumes a paused container from its main button, without confirmation', async () => {
    jest.mocked(runContainerAction).mockResolvedValue(undefined);
    jest.mocked(inspectContainer).mockResolvedValue(
      makeContainerInspect({
        Id: 'old',
        State: { ...makeContainerInspect().State, Status: 'paused', Paused: true },
      }),
    );
    await renderContainer();
    expect(screen.queryByRole('button', { name: 'Restart' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Resume' }));
    await waitFor(() =>
      expect(runContainerAction).toHaveBeenCalledWith(expect.anything(), 1, 'old', 'unpause'),
    );
  });

  it("hides the menu on Portainer's own container", async () => {
    jest
      .mocked(inspectContainer)
      .mockResolvedValue(makeContainerInspect({ Id: 'old', IsPortainer: true }));
    await renderContainer();
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  });

  describe('live usage', () => {
    it('shows the latest CPU and memory reading of a running container', async () => {
      await renderContainer();
      expect(await screen.findByText('25%')).toBeOnTheScreen();
      expect(screen.getByText('300 MB of 1.0 GB')).toBeOnTheScreen();
      expect(fetchContainerStats).toHaveBeenCalledWith(expect.anything(), 1, 'old');
    });

    it('reads nothing from a stopped container', async () => {
      jest.mocked(inspectContainer).mockResolvedValue(
        makeContainerInspect({
          Id: 'old',
          State: { ...makeContainerInspect().State, Status: 'exited', Running: false },
        }),
      );
      await renderContainer();
      expect(screen.queryByText('Live usage')).toBeNull();
      expect(fetchContainerStats).not.toHaveBeenCalled();
    });

    it('says when a reading fails, with a retry', async () => {
      jest.mocked(fetchContainerStats).mockRejectedValue(new Error('Stats refused'));
      await renderContainer();
      expect(await screen.findByText('Stats refused')).toBeOnTheScreen();
      jest.mocked(fetchContainerStats).mockResolvedValue(stats(40, 300_000_000));
      fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
      expect(await screen.findByText('40%')).toBeOnTheScreen();
    });
  });

  describe('inspect details', () => {
    it('keeps variables folded, then hides credential values until tapped', async () => {
      jest.mocked(inspectContainer).mockResolvedValue(
        makeContainerInspect({
          Id: 'old',
          Config: {
            ...makeContainerInspect().Config,
            Env: ['TZ=Europe/Paris', 'DB_PASSWORD=hunter2'],
          },
        }),
      );
      await renderContainer();
      expect(screen.queryByText('TZ')).toBeNull();

      fireEvent.press(screen.getByRole('button', { name: /Environment variables/ }));
      expect(screen.getByText('Europe/Paris')).toBeOnTheScreen();
      expect(screen.queryByText('hunter2')).toBeNull();

      fireEvent.press(screen.getByRole('button', { name: 'Show DB_PASSWORD' }));
      expect(screen.getByText('hunter2')).toBeOnTheScreen();
    });

    it("opens a published port on Portainer's host for a local environment", async () => {
      const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
      jest.mocked(inspectContainer).mockResolvedValue(
        makeContainerInspect({
          Id: 'old',
          NetworkSettings: {
            Networks: {},
            Ports: { '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '8080' }], '9000/tcp': null },
          },
        }),
      );
      await renderContainer();

      expect(await screen.findByText('80/tcp')).toBeOnTheScreen();
      expect(screen.getByText('not published')).toBeOnTheScreen();
      fireEvent.press(
        await screen.findByRole('button', { name: 'Open http://portainer.lan:8080' }),
      );
      expect(openURL).toHaveBeenCalledWith('http://portainer.lan:8080');
    });

    it("prefers the environment's public address for port links", async () => {
      jest
        .mocked(listEndpoints)
        .mockResolvedValue([makeEndpoint({ Id: 1, PublicURL: 'apps.lan' })]);
      jest.mocked(inspectContainer).mockResolvedValue(
        makeContainerInspect({
          Id: 'old',
          NetworkSettings: { Networks: {}, Ports: { '80/tcp': [{ HostPort: '8080' }] } },
        }),
      );
      await renderContainer();
      expect(
        await screen.findByRole('button', { name: 'Open http://apps.lan:8080' }),
      ).toBeOnTheScreen();
    });

    it('shows what the failing healthcheck printed', async () => {
      const base = makeContainerInspect();
      jest.mocked(inspectContainer).mockResolvedValue({
        ...base,
        Id: 'old',
        State: {
          ...base.State,
          Health: {
            Status: 'unhealthy',
            FailingStreak: 3,
            Log: [
              {
                Start: '2026-12-16T10:00:00Z',
                End: '2026-12-16T10:00:01Z',
                ExitCode: 1,
                Output: 'curl: (7) Failed to connect\n',
              },
            ],
          },
        },
      });
      await renderContainer();
      expect(screen.getByText('3 failed checks in a row')).toBeOnTheScreen();
      expect(screen.getByText('Failed (exit 1)')).toBeOnTheScreen();
      expect(screen.getByText('curl: (7) Failed to connect')).toBeOnTheScreen();
    });
  });

  describe('logs', () => {
    const lines = [
      { timestamp: '2026-10-07T12:00:00.100Z', text: 'booting' },
      { timestamp: '2026-10-07T12:00:01.200Z', text: 'ready' },
    ];

    async function openLogs() {
      await renderContainer();
      fireEvent.press(screen.getByRole('button', { name: 'Show logs' }));
      await screen.findByText('ready');
    }

    beforeEach(() => {
      jest.mocked(fetchContainerLogs).mockResolvedValue(lines);
    });

    it('loads only when asked, the last 500 lines by default', async () => {
      await renderContainer();
      expect(fetchContainerLogs).not.toHaveBeenCalled();
      fireEvent.press(screen.getByRole('button', { name: 'Show logs' }));
      expect(await screen.findByText('booting')).toBeOnTheScreen();
      expect(fetchContainerLogs).toHaveBeenCalledWith(expect.anything(), 1, 'old', {
        tail: 500,
        since: undefined,
      });
      expect(screen.getByText('2 lines')).toBeOnTheScreen();
    });

    it('switches to a period, asking Docker for the lines since then', async () => {
      await openLogs();
      fireEvent.press(screen.getByRole('button', { name: '1 h' }));
      await waitFor(() =>
        expect(fetchContainerLogs).toHaveBeenLastCalledWith(expect.anything(), 1, 'old', {
          tail: undefined,
          since: expect.stringMatching(/^\d+$/) as unknown,
        }),
      );
    });

    it('shows the time of each line on demand', async () => {
      await openLogs();
      // The time is a Text nested in the line's: matched by substring.
      expect(screen.queryAllByText(/\d{2}:\d{2}:01\.200/)).toHaveLength(0);
      fireEvent.press(screen.getByRole('button', { name: 'Show timestamps' }));
      expect(screen.queryAllByText(/\d{2}:\d{2}:01\.200/).length).toBeGreaterThan(0);
    });

    it('copies and shares the lines, with timestamps when shown', async () => {
      const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
      await openLogs();
      fireEvent.press(screen.getByRole('button', { name: 'Copy logs' }));
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith('booting\nready');
      expect(await screen.findByRole('button', { name: 'Logs copied' })).toBeOnTheScreen();

      fireEvent.press(screen.getByRole('button', { name: 'Show timestamps' }));
      fireEvent.press(screen.getByRole('button', { name: 'Share logs' }));
      expect(shareSpy).toHaveBeenCalledWith({
        title: 'Logs for web',
        message: '2026-10-07T12:00:00.100Z booting\n2026-10-07T12:00:01.200Z ready',
      });
    });

    it('opens and closes the full screen view with the same toggle', async () => {
      await openLogs();
      fireEvent.press(screen.getByRole('button', { name: 'Full screen' }));
      expect(await screen.findByText('Logs · web')).toBeOnTheScreen();
      // The controls exist both in the card and over it: the modal's come last.
      fireEvent.press(screen.getAllByRole('button', { name: 'Exit full screen' }).at(-1)!);
      await waitFor(() => expect(screen.queryByText('Logs · web')).toBeNull());
    });

    it('follows live, asking only for the lines after the last one', async () => {
      await openLogs();
      jest.useFakeTimers();
      try {
        jest.mocked(fetchContainerLogs).mockResolvedValue([
          { timestamp: '2026-10-07T12:00:01.200Z', text: 'ready' },
          { timestamp: '2026-10-07T12:00:02.300Z', text: 'request served' },
        ]);
        fireEvent.press(screen.getByRole('button', { name: 'Follow live' }));
        // Past the poll, plus React Query's batched notification (a timer too).
        await act(async () => {
          await jest.advanceTimersByTimeAsync(2100);
        });
        expect(fetchContainerLogs).toHaveBeenLastCalledWith(expect.anything(), 1, 'old', {
          since: '1791374401.200',
          tail: undefined,
        });
        expect(screen.getByText('request served')).toBeOnTheScreen();
        // The repeated last line isn't doubled.
        expect(screen.getAllByText('ready')).toHaveLength(1);
        expect(screen.getByText('3 lines · live')).toBeOnTheScreen();
        // Unmounted under fake timers, so the poll is cleared by the same clock.
        screen.unmount();
      } finally {
        jest.useRealTimers();
      }
    });
  });
});

describe('container favorite', () => {
  const lan = 'https://portainer.lan';

  it('pins the container by name, then unpins it', async () => {
    await renderContainer();
    fireEvent.press(await screen.findByRole('button', { name: 'Add to favorites' }));
    // The header takes the new options on the next render.
    expect(await screen.findByRole('button', { name: 'Remove from favorites' })).toBeOnTheScreen();
    await waitFor(async () =>
      expect(await loadFavorites(lan, 1)).toEqual([{ kind: 'container', name: 'web' }]),
    );

    fireEvent.press(screen.getByRole('button', { name: 'Remove from favorites' }));
    expect(await screen.findByRole('button', { name: 'Add to favorites' })).toBeOnTheScreen();
    await waitFor(async () => expect(await loadFavorites(lan, 1)).toEqual([]));
  });

  it('refuses a new favorite when the environment has its fill', async () => {
    await saveFavorites(
      lan,
      1,
      Array.from({ length: MAX_FAVORITES }, (_, i) => ({ kind: 'container', name: `c${i}` })),
    );
    await renderContainer();
    fireEvent.press(await screen.findByRole('button', { name: 'Add to favorites' }));
    expect(Alert.alert).toHaveBeenCalledWith('Favorites full', expect.stringContaining('10'));
    expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeOnTheScreen();
    expect(await loadFavorites(lan, 1)).toHaveLength(MAX_FAVORITES);
  });
});
