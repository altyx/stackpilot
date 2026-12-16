import type { ContainerInspect } from '../api/types';
import { makeContainerInspect } from '../testing/fixtures';
import {
  addressHost,
  dockerHost,
  healthLog,
  parseEnv,
  portUrl,
  publishedPorts,
  sortedLabels,
  type PublishedPort,
} from './inspect';

describe('parseEnv', () => {
  it('splits on the first equal sign and sorts by name', () => {
    expect(parseEnv(['PATH=/usr/bin', 'DSN=pg://u:p@h/db?a=b', 'EMPTY='])).toEqual([
      { name: 'DSN', value: 'pg://u:p@h/db?a=b' },
      { name: 'EMPTY', value: '' },
      { name: 'PATH', value: '/usr/bin' },
    ]);
  });

  it('keeps a variable declared without a value', () => {
    expect(parseEnv(['FLAG'])).toEqual([{ name: 'FLAG', value: '' }]);
    expect(parseEnv(null)).toEqual([]);
  });
});

function withPorts(
  overrides: Partial<{
    live: ContainerInspect['NetworkSettings']['Ports'];
    configured: ContainerInspect['HostConfig']['PortBindings'];
    exposed: Record<string, object>;
  }>,
): ContainerInspect {
  const base = makeContainerInspect();
  return {
    ...base,
    Config: { ...base.Config, ExposedPorts: overrides.exposed },
    HostConfig: { ...base.HostConfig, PortBindings: overrides.configured },
    NetworkSettings: { ...base.NetworkSettings, Ports: overrides.live },
  };
}

describe('publishedPorts', () => {
  it('lists a port bound on both IPv4 and IPv6 wildcards once', () => {
    const inspect = withPorts({
      live: {
        '80/tcp': [
          { HostIp: '0.0.0.0', HostPort: '8080' },
          { HostIp: '::', HostPort: '8080' },
        ],
      },
    });
    expect(publishedPorts(inspect)).toEqual([
      { containerPort: 80, protocol: 'tcp', hostPort: 8080, hostIp: null },
    ]);
  });

  it('keeps exposed but unpublished ports, sorted by container port', () => {
    const inspect = withPorts({
      live: { '443/tcp': [{ HostIp: '127.0.0.1', HostPort: '8443' }], '53/udp': null },
      exposed: { '9000/tcp': {} },
    });
    expect(publishedPorts(inspect)).toEqual([
      { containerPort: 53, protocol: 'udp', hostPort: null, hostIp: null },
      { containerPort: 443, protocol: 'tcp', hostPort: 8443, hostIp: '127.0.0.1' },
      { containerPort: 9000, protocol: 'tcp', hostPort: null, hostIp: null },
    ]);
  });

  it('falls back to the configured bindings of a stopped container', () => {
    const inspect = withPorts({ live: {}, configured: { '80/tcp': [{ HostPort: '8080' }] } });
    expect(publishedPorts(inspect)).toEqual([
      { containerPort: 80, protocol: 'tcp', hostPort: 8080, hostIp: null },
    ]);
  });

  it('is empty without ports', () => {
    expect(publishedPorts(makeContainerInspect())).toEqual([]);
  });
});

describe('addressHost', () => {
  it.each([
    ['tcp://10.0.0.5:2375', '10.0.0.5'],
    ['https://portainer.lan:9443/', 'portainer.lan'],
    ['10.0.0.5:9001', '10.0.0.5'],
    ['docker.example.com', 'docker.example.com'],
    ['https://admin@[fd00::1]:9443', '[fd00::1]'],
  ])('reads the host of %s', (address, host) => {
    expect(addressHost(address)).toBe(host);
  });

  it('names no machine for a local socket or nothing', () => {
    expect(addressHost('unix:///var/run/docker.sock')).toBeNull();
    expect(addressHost('npipe:////./pipe/docker_engine')).toBeNull();
    expect(addressHost('')).toBeNull();
    expect(addressHost(undefined)).toBeNull();
  });
});

describe('dockerHost', () => {
  const portainerUrl = 'https://portainer.lan:9443';

  it("prefers the environment's public address", () => {
    expect(
      dockerHost({ publicUrl: 'apps.lan', endpointUrl: 'tcp://10.0.0.5:2375', portainerUrl }),
    ).toBe('apps.lan');
  });

  it("uses a remote host's address, else Portainer's for a local socket", () => {
    expect(dockerHost({ publicUrl: '', endpointUrl: 'tcp://10.0.0.5:2375', portainerUrl })).toBe(
      '10.0.0.5',
    );
    expect(dockerHost({ endpointUrl: 'unix:///var/run/docker.sock', portainerUrl })).toBe(
      'portainer.lan',
    );
  });
});

describe('portUrl', () => {
  const port = (overrides: Partial<PublishedPort>): PublishedPort => ({
    containerPort: 80,
    protocol: 'tcp',
    hostPort: 8080,
    hostIp: null,
    ...overrides,
  });

  it('opens a port published on every interface on the Docker host', () => {
    expect(portUrl(port({}), 'nas.lan')).toBe('http://nas.lan:8080');
  });

  it('guesses HTTPS from well-known ports and drops default ports', () => {
    expect(portUrl(port({ containerPort: 443, hostPort: 8443 }), 'nas.lan')).toBe(
      'https://nas.lan:8443',
    );
    expect(portUrl(port({ hostPort: 80 }), 'nas.lan')).toBe('http://nas.lan');
    expect(portUrl(port({ containerPort: 443, hostPort: 443 }), 'nas.lan')).toBe('https://nas.lan');
  });

  it('uses the address a port is bound to', () => {
    expect(portUrl(port({ hostIp: '192.168.1.20' }), 'nas.lan')).toBe('http://192.168.1.20:8080');
    expect(portUrl(port({ hostIp: 'fd00::2' }), 'nas.lan')).toBe('http://[fd00::2]:8080');
  });

  it('offers no link the phone could not follow', () => {
    expect(portUrl(port({ hostIp: '127.0.0.1' }), 'nas.lan')).toBeNull();
    expect(portUrl(port({ protocol: 'udp' }), 'nas.lan')).toBeNull();
    expect(portUrl(port({ hostPort: null }), 'nas.lan')).toBeNull();
    expect(portUrl(port({}), null)).toBeNull();
  });
});

describe('sortedLabels', () => {
  it('sorts labels by name', () => {
    expect(sortedLabels({ 'com.docker.compose.service': 'web', app: 'shop' })).toEqual([
      ['app', 'shop'],
      ['com.docker.compose.service', 'web'],
    ]);
    expect(sortedLabels(null)).toEqual([]);
  });
});

describe('healthLog', () => {
  it('lists runs newest first, without the trailing newline', () => {
    const base = makeContainerInspect();
    const inspect: ContainerInspect = {
      ...base,
      State: {
        ...base.State,
        Health: {
          Status: 'unhealthy',
          FailingStreak: 1,
          Log: [
            {
              Start: '2026-12-16T10:00:00Z',
              End: '2026-12-16T10:00:01Z',
              ExitCode: 0,
              Output: 'ok\n',
            },
            {
              Start: '2026-12-16T10:00:30Z',
              End: '2026-12-16T10:00:31Z',
              ExitCode: 1,
              Output: 'refused\n',
            },
          ],
        },
      },
    };
    expect(healthLog(inspect).map((entry) => [entry.ExitCode, entry.Output])).toEqual([
      [1, 'refused'],
      [0, 'ok'],
    ]);
  });

  it('is empty without a healthcheck', () => {
    expect(healthLog(makeContainerInspect())).toEqual([]);
  });
});
