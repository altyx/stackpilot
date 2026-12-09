import * as SecureStore from 'expo-secure-store';
import type { AuthMode, Session } from '../api/types';
import { instanceScope } from '../lib/instanceScope';

const SESSION_KEY = 'portainer.session';
const LAST_LOGIN_KEY = 'portainer.lastLogin';
/** Prefix of the per-instance keys; alone, the record of earlier versions. */
const LAST_ENDPOINT_KEY = 'portainer.lastEndpoint';

/** What's used to pre-fill the login form — never the token. */
export type LastLogin = Pick<Session, 'baseUrl' | 'mode' | 'username'>;

/**
 * The session holds an access token: it lives in the iOS Keychain / Android
 * Keystore, never in AsyncStorage.
 */
export async function saveSession(session: Session): Promise<void> {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  const lastLogin: LastLogin = {
    baseUrl: session.baseUrl,
    mode: session.mode,
    username: session.username,
  };
  // Survives `clearSession`: it's precisely after signing out that it's useful.
  await SecureStore.setItemAsync(LAST_LOGIN_KEY, JSON.stringify(lastLogin), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function loadLastLogin(): Promise<LastLogin | null> {
  const raw = await SecureStore.getItemAsync(LAST_LOGIN_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LastLogin;
    return parsed.baseUrl && isAuthMode(parsed.mode) ? parsed : null;
  } catch {
    return null;
  }
}

function isAuthMode(value: unknown): value is AuthMode {
  return value === 'apiKey' || value === 'jwt';
}

export async function loadSession(): Promise<Session | null> {
  const raw = await SecureStore.getItemAsync(SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Session;
    return parsed.baseUrl && parsed.token && parsed.mode ? parsed : null;
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY);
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
  // Survives `clearSession`, like `LAST_LOGIN_KEY`: signing back into the
  // same instance reopens the last environment viewed.
  await SecureStore.setItemAsync(lastEndpointKey(baseUrl), String(endpointId), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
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
