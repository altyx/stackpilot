import {
  alertTarget,
  cleanLabel,
  MAX_SERVER_LABEL,
  MAX_SERVERS,
  nextServer,
  sanitizeServers,
  serverName,
  type ServerRecord,
} from './servers';

const lan: ServerRecord = { baseUrl: 'https://portainer.lan', mode: 'apiKey', instanceId: 'i-lan' };
const cloud: ServerRecord = {
  baseUrl: 'https://cloud.example.com',
  mode: 'jwt',
  instanceId: 'i-cloud',
};
const home: ServerRecord = { baseUrl: 'http://192.168.1.2:9000', mode: 'apiKey' };

describe('serverName', () => {
  it('prefers the name given, else the address without its scheme', () => {
    expect(serverName({ ...lan, label: 'Home lab' })).toBe('Home lab');
    expect(serverName(lan)).toBe('portainer.lan');
    expect(serverName(home)).toBe('192.168.1.2:9000');
  });
});

describe('cleanLabel', () => {
  it('trims, caps the length, and drops an empty name', () => {
    expect(cleanLabel('  Home  ')).toBe('Home');
    expect(cleanLabel('   ')).toBeUndefined();
    expect(cleanLabel('x'.repeat(100))).toHaveLength(MAX_SERVER_LABEL);
  });
});

describe('sanitizeServers', () => {
  it('keeps readable entries once each, up to the limit', () => {
    expect(sanitizeServers('nope')).toEqual([]);
    expect(
      sanitizeServers([
        lan,
        { ...lan, mode: 'jwt' },
        { baseUrl: 'https://x', mode: 'magic' },
        { mode: 'jwt' },
        null,
        { ...cloud, label: '  ', username: 3 },
      ]),
    ).toEqual([lan, cloud]);
    const many = Array.from({ length: 20 }, (_, i) => ({ baseUrl: `https://s${i}`, mode: 'jwt' }));
    expect(sanitizeServers(many)).toHaveLength(MAX_SERVERS);
  });
});

describe('nextServer', () => {
  it('picks the first other server still signed in', () => {
    const servers = [lan, cloud, home];
    expect(nextServer(servers, new Set([lan.baseUrl, home.baseUrl]), lan.baseUrl)).toBe(
      home.baseUrl,
    );
    expect(nextServer(servers, new Set([lan.baseUrl]), lan.baseUrl)).toBeNull();
  });
});

describe('alertTarget', () => {
  const servers = [lan, cloud, home];
  const connected = new Set([lan.baseUrl, home.baseUrl]);

  it('finds the server by its instance id, whichever is active', () => {
    expect(alertTarget('i-lan', servers, connected, home.baseUrl)).toEqual({
      kind: 'open',
      baseUrl: lan.baseUrl,
    });
  });

  it('says when that server is signed out', () => {
    expect(alertTarget('i-cloud', servers, connected, lan.baseUrl)).toEqual({
      kind: 'signedOut',
      baseUrl: cloud.baseUrl,
    });
  });

  it('ignores an alert from an unknown instance', () => {
    expect(alertTarget('i-other', servers, connected, lan.baseUrl)).toEqual({ kind: 'unknown' });
  });

  it('opens an alert from an older watcher on the active server', () => {
    expect(alertTarget(undefined, servers, connected, home.baseUrl)).toEqual({
      kind: 'open',
      baseUrl: home.baseUrl,
    });
    expect(alertTarget(undefined, servers, connected, cloud.baseUrl)).toEqual({ kind: 'unknown' });
  });
});
