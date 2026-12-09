import { QueryClient } from '@tanstack/react-query';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Text } from 'react-native';
import OverviewScreen from '../app/(drawer)/endpoints/[endpointId]/overview';
import {
  fetchContainerStats,
  fetchDiskUsage,
  fetchDockerInfo,
  fetchImageStatus,
  inspectContainer,
  listContainers,
  listEndpoints,
  listImages,
  listStacks,
  listVolumes,
} from '../src/api/portainer';
import type { ContainerStatsResponse } from '../src/api/types';
import {
  makeContainer,
  makeContainerInspect,
  makeEndpoint,
  makeImage,
  makeStack,
  makeVolume,
} from '../src/testing/fixtures';
import { loadFavorites, saveFavorites } from '../src/favorites/storage';
import { memory } from '../src/testing/secureStoreMock';
import { createTestLayout, seedSession } from '../src/testing/TestLayout';

jest.mock(
  'expo-secure-store',
  () =>
    jest.requireActual<typeof import('../src/testing/secureStoreMock')>(
      '../src/testing/secureStoreMock',
    ).secureStoreMock,
);
jest.mock('../src/api/portainer', () => ({
  listEndpoints: jest.fn(),
  listContainers: jest.fn(),
  listStacks: jest.fn(),
  listImages: jest.fn(),
  listVolumes: jest.fn(),
  fetchDockerInfo: jest.fn(),
  fetchDiskUsage: jest.fn(),
  fetchContainerStats: jest.fn(),
  fetchImageStatus: jest.fn(),
  inspectContainer: jest.fn(),
}));

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const Layout = createTestLayout(queryClient);
const Containers = () => <Text>Liste des conteneurs</Text>;
const ContainerDetail = () => <Text>Container detail</Text>;
const Images = () => <Text>Liste des images</Text>;

const compose = (project: string) => ({ 'com.docker.compose.project': project });
const web = makeContainer({
  Id: 'web',
  Names: ['/web'],
  Image: 'nginx:1.27',
  ImageID: 'sha256:nginx',
  Status: 'Up 2 hours (healthy)',
  Labels: compose('blog'),
});
const db = makeContainer({
  Id: 'db',
  Names: ['/db'],
  Image: 'postgres:16',
  ImageID: 'sha256:pg',
  Status: 'Up 2 hours (unhealthy)',
  Labels: compose('blog'),
});
const worker = makeContainer({
  Id: 'worker',
  Names: ['/worker'],
  State: 'exited',
  Status: 'Exited (1) 5 minutes ago',
  Labels: compose('jobs'),
});

const stoppedWorker = makeContainerInspect({
  Id: 'worker',
  State: {
    Status: 'exited',
    Running: false,
    Paused: false,
    Restarting: false,
    ExitCode: 1,
    StartedAt: '2026-09-16T14:05:00Z',
    FinishedAt: '2026-09-16T15:05:00Z',
  },
  HostConfig: { RestartPolicy: { Name: 'unless-stopped', MaximumRetryCount: 0 } },
});
const crashedWorker = makeContainerInspect({
  ...stoppedWorker,
  HostConfig: { RestartPolicy: { Name: 'no', MaximumRetryCount: 0 } },
});

/** `cpu` is the share of one core over the sample, on a 2-core host. */
function stats(cpu: number, memory: number): ContainerStatsResponse {
  return {
    cpu_stats: { cpu_usage: { total_usage: cpu * 20 }, system_cpu_usage: 4_000, online_cpus: 2 },
    precpu_stats: { cpu_usage: { total_usage: 0 }, system_cpu_usage: 0 },
    memory_stats: { usage: memory },
  };
}

function renderOverview() {
  renderRouter(
    {
      _layout: Layout,
      '(drawer)/endpoints/[endpointId]/overview': OverviewScreen,
      '(drawer)/endpoints/[endpointId]/index': Containers,
      'endpoints/[endpointId]/containers/[containerId]': ContainerDetail,
      '(drawer)/endpoints/[endpointId]/images': Images,
    },
    { initialUrl: '/endpoints/1/overview' },
  );
}

beforeEach(() => {
  memory.clear();
  seedSession();
  queryClient.clear();
  jest.clearAllMocks();
  jest.mocked(listEndpoints).mockResolvedValue([makeEndpoint({ Id: 1 })]);
  jest.mocked(listContainers).mockResolvedValue([web, db, worker]);
  jest.mocked(listStacks).mockResolvedValue([makeStack({ Name: 'blog' })]);
  jest.mocked(inspectContainer).mockResolvedValue(crashedWorker);
  jest
    .mocked(listImages)
    .mockResolvedValue([
      makeImage({ Id: 'sha256:nginx', RepoTags: ['nginx:1.27'] }),
      makeImage({ Id: 'sha256:old', RepoTags: ['old:1'] }),
    ]);
  jest.mocked(listVolumes).mockResolvedValue([makeVolume({ Name: 'pgdata' })]);
  jest.mocked(fetchDockerInfo).mockResolvedValue({ NCPU: 2, MemTotal: 4_000_000_000 });
  jest
    .mocked(fetchContainerStats)
    .mockImplementation((_session, _endpoint, id) =>
      Promise.resolve(id === 'web' ? stats(30, 500_000_000) : stats(90, 1_500_000_000)),
    );
  jest.mocked(fetchDiskUsage).mockResolvedValue({
    LayersSize: 3_000_000_000,
    Images: [{ Size: 1_000_000_000, SharedSize: 0, Containers: 0 }],
    Containers: [],
    Volumes: [{ Name: 'pgdata', UsageData: { Size: 2_000_000_000, RefCount: 1 } }],
    BuildCache: [],
  });
});

describe('overview screen', () => {
  it('lists the containers needing a look, most urgent first', async () => {
    renderOverview();
    expect(await screen.findByText('2 containers to check')).toBeOnTheScreen();
    expect(screen.getByText('Failing healthcheck')).toBeOnTheScreen();
    expect(screen.getByText('Exited abnormally')).toBeOnTheScreen();

    // The health card comes first; the resources card may list db too.
    fireEvent.press(screen.getAllByText('db')[0]);
    await waitFor(() => expect(screen).toHavePathname('/endpoints/1/containers/db'));
  });

  it('leaves out a container stopped on purpose despite its exit code', async () => {
    jest.mocked(inspectContainer).mockResolvedValue(stoppedWorker);
    renderOverview();
    expect(await screen.findByText('1 container to check')).toBeOnTheScreen();
    expect(screen.queryByText('Exited abnormally')).toBeNull();
    expect(inspectContainer).toHaveBeenCalledTimes(1);
    expect(inspectContainer).toHaveBeenCalledWith(expect.anything(), 1, 'worker');
  });

  it('says so when everything runs fine', async () => {
    jest.mocked(listContainers).mockResolvedValue([web]);
    renderOverview();
    expect(await screen.findByText('All good')).toBeOnTheScreen();
  });

  it('counts containers, stacks, images and volumes, then their health', async () => {
    renderOverview();
    expect(await screen.findByText('2/3')).toBeOnTheScreen();
    expect(await screen.findByText('1/2')).toBeOnTheScreen();
    expect(screen.getByText('1 stopped')).toBeOnTheScreen();
    // One unused image and one unused volume: the two tiles share the caption.
    await waitFor(() => expect(screen.getAllByText('1 unused')).toHaveLength(2));
    expect(screen.getByLabelText('Healthy: 1')).toBeOnTheScreen();
    expect(screen.getByLabelText('Unhealthy: 1')).toBeOnTheScreen();
    expect(screen.getByLabelText('No healthcheck: 1')).toBeOnTheScreen();

    fireEvent.press(screen.getByRole('link', { name: 'Containers, 2/3 running' }));
    await waitFor(() => expect(screen).toHavePathname('/endpoints/1'));
  });

  it('measures running containers only, against the host capacity', async () => {
    renderOverview();
    expect(await screen.findByText('60% of 2 cores')).toBeOnTheScreen();
    expect(screen.getByText('2.0 GB / 4.0 GB')).toBeOnTheScreen();
    expect(fetchContainerStats).toHaveBeenCalledTimes(2);
    expect(fetchContainerStats).not.toHaveBeenCalledWith(expect.anything(), 1, 'worker');
    // Heaviest first.
    const names = screen.getAllByText(/^(web|db)$/).map((node) => node.props.children as string);
    expect(names.slice(-2)).toEqual(['db', 'web']);
  });

  it('breaks down disk usage and what a cleanup would free', async () => {
    renderOverview();
    expect(await screen.findByText('5.0 GB')).toBeOnTheScreen();
    expect(screen.getByText('Build cache')).toBeOnTheScreen();
    expect(screen.getByText(/1.0 GB reclaimable/)).toBeOnTheScreen();
  });

  it('explains why updates are unknown without the registry check', async () => {
    renderOverview();
    expect(
      await screen.findByText(/Portainer does not compare this environment/),
    ).toBeOnTheScreen();
    expect(fetchImageStatus).not.toHaveBeenCalled();
  });

  it('counts outdated images once each, and links to them', async () => {
    const replica = makeContainer({ Id: 'db2', Names: ['/db2'], ImageID: 'sha256:pg' });
    jest.mocked(listContainers).mockResolvedValue([web, db, replica]);
    jest
      .mocked(listEndpoints)
      .mockResolvedValue([makeEndpoint({ Id: 1, EnableImageNotification: true })]);
    jest
      .mocked(fetchImageStatus)
      .mockImplementation((_session, _endpoint, id) =>
        Promise.resolve(id === 'web' ? 'updated' : 'outdated'),
      );
    renderOverview();

    fireEvent.press(await screen.findByRole('link', { name: '1 image to update' }));
    await waitFor(() => expect(screen).toHavePathname('/endpoints/1/images'));
    expect(screen).toHaveSearchParams({ endpointId: '1', filter: 'outdated' });
  });

  it('says when every image is up to date', async () => {
    jest
      .mocked(listEndpoints)
      .mockResolvedValue([makeEndpoint({ Id: 1, EnableImageNotification: true })]);
    jest.mocked(fetchImageStatus).mockResolvedValue('updated');
    renderOverview();
    expect(await screen.findByText('All images are up to date')).toBeOnTheScreen();
  });
});

describe('overview favorites', () => {
  const lan = 'https://portainer.lan';

  it('shows no favorites section until a container is pinned', async () => {
    renderOverview();
    expect(await screen.findByText('2 containers to check')).toBeOnTheScreen();
    expect(screen.queryByText('Favorites')).toBeNull();
  });

  it('lists the favorites with their status, opening their screen', async () => {
    await saveFavorites(lan, 1, [{ kind: 'container', name: 'web' }]);
    renderOverview();
    expect(await screen.findByText('Favorites')).toBeOnTheScreen();
    fireEvent.press(screen.getByText('Up 2 hours (healthy)'));
    await waitFor(() => expect(screen).toHavePathname('/endpoints/1/containers/web'));
  });

  it("keeps a favorite whose container is gone, until it's removed", async () => {
    await saveFavorites(lan, 1, [
      { kind: 'container', name: 'web' },
      { kind: 'container', name: 'cache' },
    ]);
    renderOverview();
    expect(await screen.findByText('Not found on this environment')).toBeOnTheScreen();

    fireEvent.press(screen.getByRole('button', { name: 'Remove cache from favorites' }));
    await waitFor(() => expect(screen.queryByText('cache')).toBeNull());
    await waitFor(async () =>
      expect(await loadFavorites(lan, 1)).toEqual([{ kind: 'container', name: 'web' }]),
    );
  });

  it("leaves another instance's favorites out", async () => {
    await saveFavorites('https://portainer.example.com', 1, [{ kind: 'container', name: 'web' }]);
    renderOverview();
    expect(await screen.findByText('2 containers to check')).toBeOnTheScreen();
    expect(screen.queryByText('Favorites')).toBeNull();
  });
});
