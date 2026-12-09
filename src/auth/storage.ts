import * as SecureStore from 'expo-secure-store';
import type { AuthMode, Session } from '../api/types';
import { instanceScope } from '../lib/instanceScope';
import { MAX_SERVERS, sanitizeServers, type ServerRecord } from '../lib/servers';

/** Records of earlier versions, which knew a single server. */
const LEGACY_SESSION_KEY = 'portainer.session';
const LEGACY_LAST_LOGIN_KEY = 'portainer.lastLogin';
/** The servers the app knows, without their tokens. */
const SERVERS_KEY = 'portainer.servers';
/** Address of the server last opened, kept even once signed out of it. */
const ACTIVE_SERVER_KEY = 'portainer.activeServer';
/** Prefix of the token keys, one per server. */
const TOKEN_KEY = 'portainer.token';
/** Prefix of the per-instance keys; alone, the record of earlier versions. */
const LAST_ENDPOINT_KEY = 'portainer.lastEndpoint';

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/** What's used to pre-fill the login form — never the token. */
export type LastLogin = Pick<Session, 'baseUrl' | 'mode' | 'username'>;

export interface StoredServers {
  servers: ServerRecord[];
  active: string | null;
}

function tokenKey(baseUrl: string): string {
  return `${TOKEN_KEY}.${instanceScope(baseUrl)}`;
}

/** The known servers and the one last opened, as earlier versions left them. */
export async function loadServers(): Promise<StoredServers> {
  await migrateLegacySession();
  const servers = parse(await SecureStore.getItemAsync(SERVERS_KEY), sanitizeServers, []);
  const active = await SecureStore.getItemAsync(ACTIVE_SERVER_KEY);
  return { servers, active: active && servers.some((s) => s.baseUrl === active) ? active : null };
}

export async function saveServers(servers: readonly ServerRecord[]): Promise<void> {
  await SecureStore.setItemAsync(SERVERS_KEY, JSON.stringify(servers), OPTIONS);
}

export async function saveActiveServer(baseUrl: string | null): Promise<void> {
  if (baseUrl === null) await SecureStore.deleteItemAsync(ACTIVE_SERVER_KEY);
  else await SecureStore.setItemAsync(ACTIVE_SERVER_KEY, baseUrl, OPTIONS);
}

/**
 * A token is an access credential: it lives in the iOS Keychain / Android
 * Keystore, never in AsyncStorage, under a key of its own so that the list
 * of servers never carries one.
 */
export async function saveToken(baseUrl: string, token: string): Promise<void> {
  await SecureStore.setItemAsync(tokenKey(baseUrl), token, OPTIONS);
}

export async function loadToken(baseUrl: string): Promise<string | null> {
  return (await SecureStore.getItemAsync(tokenKey(baseUrl))) || null;
}

export async function deleteToken(baseUrl: string): Promise<void> {
  await SecureStore.deleteItemAsync(tokenKey(baseUrl));
}

function parse<T>(raw: string | null, read: (value: unknown) => T, fallback: T): T {
  if (!raw) return fallback;
  try {
    return read(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

function readLegacySession(value: unknown): Session | null {
  const session = value as Partial<Session> | null;
  return session?.baseUrl && session.token && isAuthMode(session.mode)
    ? (session as Session)
    : null;
}

function readLegacyLastLogin(value: unknown): LastLogin | null {
  const login = value as Partial<LastLogin> | null;
  return login?.baseUrl && isAuthMode(login.mode) ? (login as LastLogin) : null;
}

function isAuthMode(value: unknown): value is AuthMode {
  return value === 'apiKey' || value === 'jwt';
}

/**
 * Earlier versions kept one session, and after signing out the address to
 * pre-fill the form with. Both become a server of the list: signed in with
 * the session's token, signed out with the address alone. The new keys are
 * written before the old ones go, so an interrupted migration loses nothing.
 */
async function migrateLegacySession(): Promise<void> {
  const rawSession = await SecureStore.getItemAsync(LEGACY_SESSION_KEY);
  const rawLastLogin = await SecureStore.getItemAsync(LEGACY_LAST_LOGIN_KEY);
  if (!rawSession && !rawLastLogin) return;

  const session = parse(rawSession, readLegacySession, null);
  const lastLogin = session ?? parse(rawLastLogin, readLegacyLastLogin, null);
  if (lastLogin) {
    const servers = parse(await SecureStore.getItemAsync(SERVERS_KEY), sanitizeServers, []);
    if (!servers.some((server) => server.baseUrl === lastLogin.baseUrl)) {
      const record: ServerRecord = { baseUrl: lastLogin.baseUrl, mode: lastLogin.mode };
      if (lastLogin.username) record.username = lastLogin.username;
      await saveServers([record, ...servers].slice(0, MAX_SERVERS));
    }
    if (session) await saveToken(session.baseUrl, session.token);
    await saveActiveServer(lastLogin.baseUrl);
  }
  await SecureStore.deleteItemAsync(LEGACY_SESSION_KEY);
  await SecureStore.deleteItemAsync(LEGACY_LAST_LOGIN_KEY);
}

/** Key of the last environment viewed, one per instance. */
function lastEndpointKey(baseUrl: string): string {
  return `${LAST_ENDPOINT_KEY}.${instanceScope(baseUrl)}`;
}

/**
 * Remembers the last environment viewed on an instance. One key per
 * instance: an environment id only makes sense on the instance that
 * assigned it, and switching to another instance must not erase it.
 */
export async function saveLastEndpoint(baseUrl: string, endpointId: number): Promise<void> {
  // Survives signing out of the instance, and removing it: signing back in
  // reopens the last environment viewed.
  await SecureStore.setItemAsync(lastEndpointKey(baseUrl), String(endpointId), OPTIONS);
}

export async function loadLastEndpoint(baseUrl: string): Promise<number | null> {
  await migrateLegacyLastEndpoint();
  const raw = await SecureStore.getItemAsync(lastEndpointKey(baseUrl));
  const endpointId = Number(raw);
  return raw && Number.isInteger(endpointId) ? endpointId : null;
}

/**
 * Earlier versions kept a single record, for the last instance only: it
 * moves under that instance's key, unless a newer value already sits there.
 */
async function migrateLegacyLastEndpoint(): Promise<void> {
  const raw = await SecureStore.getItemAsync(LAST_ENDPOINT_KEY);
  if (!raw) return;
  try {
    const legacy = JSON.parse(raw) as { baseUrl?: unknown; endpointId?: unknown };
    if (
      typeof legacy.baseUrl === 'string' &&
      legacy.baseUrl &&
      typeof legacy.endpointId === 'number' &&
      Number.isInteger(legacy.endpointId) &&
      !(await SecureStore.getItemAsync(lastEndpointKey(legacy.baseUrl)))
    ) {
      await saveLastEndpoint(legacy.baseUrl, legacy.endpointId);
    }
  } catch {
    // An unreadable record has nothing worth keeping.
  }
  await SecureStore.deleteItemAsync(LAST_ENDPOINT_KEY);
}
