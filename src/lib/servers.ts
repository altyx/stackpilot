import type { AuthMode } from '../api/types';

/**
 * Most servers the app remembers. The list is a single keychain value, which
 * the platforms want small: ten addresses with their names stay well under
 * the 2 KB iOS has historically warned about.
 */
export const MAX_SERVERS = 10;

/** Longest name a server can be given: enough to tell servers apart. */
export const MAX_SERVER_LABEL = 40;

/**
 * A Portainer server the app knows, without its token, which lives under a
 * key of its own. Identified by its normalized address: one account per
 * address.
 */
export interface ServerRecord {
  baseUrl: string;
  mode: AuthMode;
  /** Set in jwt mode only, to pre-fill the next sign-in. */
  username?: string;
  /** Name chosen by the user; the address stands in for it otherwise. */
  label?: string;
  /**
   * Portainer's `InstanceID`, from `/api/status`. The alert watcher reaches
   * Portainer by another address than the phone does: this id is what both
   * agree on.
   */
  instanceId?: string;
}

/** Name to show for a server: its own, or its address without the scheme. */
export function serverName(server: Pick<ServerRecord, 'baseUrl' | 'label'>): string {
  return server.label || server.baseUrl.replace(/^https?:\/\//i, '');
}

/** Trims a name typed by the user; an empty one falls back to the address. */
export function cleanLabel(raw: string): string | undefined {
  const label = raw.trim().slice(0, MAX_SERVER_LABEL);
  return label || undefined;
}

/** Keeps the readable entries of a stored list, without duplicates. */
export function sanitizeServers(value: unknown): ServerRecord[] {
  if (!Array.isArray(value)) return [];
  const servers: ServerRecord[] = [];
  for (const item of value as unknown[]) {
    if (servers.length >= MAX_SERVERS) break;
    if (!item || typeof item !== 'object') continue;
    const { baseUrl, mode, username, label, instanceId } = item as Record<string, unknown>;
    if (typeof baseUrl !== 'string' || !baseUrl) continue;
    if (mode !== 'apiKey' && mode !== 'jwt') continue;
    if (servers.some((server) => server.baseUrl === baseUrl)) continue;
    servers.push({
      baseUrl,
      mode,
      ...(typeof username === 'string' && username ? { username } : {}),
      ...(typeof label === 'string' && cleanLabel(label) ? { label: cleanLabel(label) } : {}),
      ...(typeof instanceId === 'string' && instanceId ? { instanceId } : {}),
    });
  }
  return servers;
}

/**
 * Server to open after `leaving` stops being usable (signed out or removed):
 * the first other one still signed in, in the list's order.
 */
export function nextServer(
  servers: readonly ServerRecord[],
  connected: ReadonlySet<string>,
  leaving: string,
): string | null {
  return (
    servers.find((server) => server.baseUrl !== leaving && connected.has(server.baseUrl))
      ?.baseUrl ?? null
  );
}

export type AlertTarget =
  { kind: 'open'; baseUrl: string } | { kind: 'signedOut'; baseUrl: string } | { kind: 'unknown' };

/**
 * Server an alert belongs to. Alerts from an older watcher carry no instance
 * id: they open on the current server, as they always did.
 */
export function alertTarget(
  instanceId: string | undefined,
  servers: readonly ServerRecord[],
  connected: ReadonlySet<string>,
  active: string | null,
): AlertTarget {
  if (!instanceId) {
    return active && connected.has(active)
      ? { kind: 'open', baseUrl: active }
      : { kind: 'unknown' };
  }
  const server = servers.find((candidate) => candidate.instanceId === instanceId);
  if (!server) return { kind: 'unknown' };
  return connected.has(server.baseUrl)
    ? { kind: 'open', baseUrl: server.baseUrl }
    : { kind: 'signedOut', baseUrl: server.baseUrl };
}
