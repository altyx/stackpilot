import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PortainerError, setUnauthorizedListener } from '../api/client';
import { fetchStatus } from '../api/portainer';
import type { Session } from '../api/types';
import i18n from '../i18n';
import { cleanLabel, MAX_SERVERS, nextServer, type ServerRecord } from '../lib/servers';
import {
  deleteToken,
  loadServers,
  loadToken,
  saveActiveServer,
  saveServers,
  saveToken,
  type LastLogin,
} from './storage';

/** A known server, as screens see it. */
export interface Server extends ServerRecord {
  /** Holds a token: opening it needs no sign-in. */
  connected: boolean;
  /** Its token was rejected by Portainer during this run of the app. */
  expired: boolean;
}

/**
 * Actions that change the active server apply it before their first await:
 * a caller can reset the navigation right after the call, in the same pass,
 * so no screen of the previous server renders with the next one's session.
 */
interface AuthState {
  /** Session on the active server, null when it's signed out or there's none. */
  session: Session | null;
  /** true until the persisted servers have been re-read at startup. */
  isRestoring: boolean;
  /** Known servers, in the order they were added. */
  servers: Server[];
  /** Address of the server last opened, signed in or not. */
  activeBaseUrl: string | null;
  /** Active server's sign-in details, to pre-fill the form. */
  lastLogin: LastLogin | null;
  /** true if the active server was signed out because Portainer rejected its token. */
  sessionExpired: boolean;
  /** Adds the server, or replaces its token, and opens it. */
  signIn: (session: Session) => Promise<void>;
  /**
   * Signs out of a server, the active one by default. Leaving the active
   * server opens the next one signed in.
   */
  signOut: (baseUrl?: string) => Promise<void>;
  /** Opens a server already signed in. */
  switchServer: (baseUrl: string) => Promise<void>;
  /** Forgets a server and its token. */
  removeServer: (baseUrl: string) => Promise<void>;
  renameServer: (baseUrl: string, label: string) => Promise<void>;
}

interface ServersState {
  servers: ServerRecord[];
  /** Token of each signed-in server, by address. */
  tokens: ReadonlyMap<string, string>;
  active: string | null;
  /** Servers whose token Portainer rejected during this run. */
  expired: ReadonlySet<string>;
}

const EMPTY: ServersState = { servers: [], tokens: new Map(), active: null, expired: new Set() };

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ServersState>(EMPTY);
  const [isRestoring, setIsRestoring] = useState(true);
  // Read by the 401 listener and the actions, which must not wait for a
  // render to see a change: several requests can fail in the same burst.
  const stateRef = useRef<ServersState>(EMPTY);
  const queryClient = useQueryClient();

  const commit = useCallback((next: ServersState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadServers()
      .then(async ({ servers, active }) => {
        const tokens = new Map<string, string>();
        await Promise.all(
          servers.map(async ({ baseUrl }) => {
            const token = await loadToken(baseUrl).catch(() => null);
            if (token) tokens.set(baseUrl, token);
          }),
        );
        if (cancelled) return;
        commit({
          servers,
          tokens,
          active: active ?? servers.find((s) => tokens.has(s.baseUrl))?.baseUrl ?? null,
          expired: new Set(),
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setIsRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, [commit]);

  /** Drops everything read from a server: nothing of it may outlive its session. */
  const forgetData = useCallback(
    (baseUrl: string) => queryClient.removeQueries({ queryKey: [baseUrl] }),
    [queryClient],
  );

  const signIn = useCallback(
    async (session: Session) => {
      const current = stateRef.current;
      const known = current.servers.find((s) => s.baseUrl === session.baseUrl);
      if (!known && current.servers.length >= MAX_SERVERS) {
        throw new PortainerError(i18n.t('servers.full', { max: MAX_SERVERS }));
      }
      const record: ServerRecord = {
        ...known,
        baseUrl: session.baseUrl,
        mode: session.mode,
        username: session.username,
      };
      if (!record.username) delete record.username;
      const servers = known
        ? current.servers.map((s) => (s === known ? record : s))
        : [...current.servers, record];

      await saveToken(session.baseUrl, session.token);
      await saveServers(servers);
      await saveActiveServer(session.baseUrl);
      // Another account on the same address may see other things.
      forgetData(session.baseUrl);
      const expired = new Set(current.expired);
      expired.delete(session.baseUrl);
      commit({
        servers,
        tokens: new Map(current.tokens).set(session.baseUrl, session.token),
        active: session.baseUrl,
        expired,
      });
    },
    [commit, forgetData],
  );

  /**
   * Signs out of one server. Leaving the active one by choice opens the next
   * server signed in; a rejected token keeps it active, so the login screen
   * says which server needs signing in again.
   */
  const endSession = useCallback(
    async (baseUrl: string, rejected: boolean) => {
      const current = stateRef.current;
      if (!current.tokens.has(baseUrl)) return;
      const tokens = new Map(current.tokens);
      tokens.delete(baseUrl);
      const expired = new Set(current.expired);
      if (rejected) expired.add(baseUrl);
      const active =
        current.active === baseUrl && !rejected
          ? (nextServer(current.servers, new Set(tokens.keys()), baseUrl) ?? baseUrl)
          : current.active;
      commit({ ...current, tokens, active, expired });
      forgetData(baseUrl);
      await deleteToken(baseUrl);
      if (active !== current.active) await saveActiveServer(active);
    },
    [commit, forgetData],
  );

  const signOut = useCallback(
    async (baseUrl?: string) => {
      const target = baseUrl ?? stateRef.current.active;
      if (target) await endSession(target, false);
    },
    [endSession],
  );

  const switchServer = useCallback(
    async (baseUrl: string) => {
      const current = stateRef.current;
      if (!current.tokens.has(baseUrl) || current.active === baseUrl) return;
      commit({ ...current, active: baseUrl });
      await saveActiveServer(baseUrl);
    },
    [commit],
  );

  const removeServer = useCallback(
    async (baseUrl: string) => {
      const current = stateRef.current;
      const servers = current.servers.filter((s) => s.baseUrl !== baseUrl);
      if (servers.length === current.servers.length) return;
      const tokens = new Map(current.tokens);
      tokens.delete(baseUrl);
      const expired = new Set(current.expired);
      expired.delete(baseUrl);
      const active =
        current.active === baseUrl
          ? (nextServer(servers, new Set(tokens.keys()), baseUrl) ?? servers[0]?.baseUrl ?? null)
          : current.active;
      commit({ servers, tokens, active, expired });
      forgetData(baseUrl);
      await deleteToken(baseUrl);
      await saveServers(servers);
      if (active !== current.active) await saveActiveServer(active);
    },
    [commit, forgetData],
  );

  const updateRecord = useCallback(
    async (baseUrl: string, change: (record: ServerRecord) => ServerRecord) => {
      const current = stateRef.current;
      if (!current.servers.some((s) => s.baseUrl === baseUrl)) return;
      const servers = current.servers.map((s) => (s.baseUrl === baseUrl ? change(s) : s));
      commit({ ...current, servers });
      await saveServers(servers);
    },
    [commit],
  );

  const renameServer = useCallback(
    (baseUrl: string, label: string) =>
      updateRecord(baseUrl, (record) => {
        const next = { ...record, label: cleanLabel(label) };
        if (!next.label) delete next.label;
        return next;
      }),
    [updateRecord],
  );

  // Alerts name their server by Portainer's instance id: learnt once per
  // signed-in server, including those signed in before this was recorded.
  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const server of state.servers) {
      if (server.instanceId || !state.tokens.has(server.baseUrl)) continue;
      if (asked.current.has(server.baseUrl)) continue;
      asked.current.add(server.baseUrl);
      fetchStatus(server.baseUrl)
        .then(({ InstanceID }) => {
          if (InstanceID) {
            return updateRecord(server.baseUrl, (record) => ({
              ...record,
              instanceId: InstanceID,
            }));
          }
        })
        .catch(() => asked.current.delete(server.baseUrl));
    }
  }, [state.servers, state.tokens, updateRecord]);

  // An expired or revoked token won't become valid again: that server is
  // signed out, and if it's the active one the root navigation guard
  // redirects to /login. Matching the token filters out 401s unrelated to a
  // known session — validating a token from the login screen, a late
  // response from a session already replaced.
  useEffect(
    () =>
      setUnauthorizedListener((token) => {
        for (const [baseUrl, held] of stateRef.current.tokens) {
          if (held === token) void endSession(baseUrl, true);
        }
      }),
    [endSession],
  );

  const { servers, tokens, active, expired } = state;
  const record = servers.find((s) => s.baseUrl === active);
  const mode = record?.mode;
  const username = record?.username;
  const token = active ? tokens.get(active) : undefined;
  // Kept stable while the active server's credentials don't change: effects
  // that depend on the session (the log follow) must not restart on a rename.
  const session = useMemo<Session | null>(
    () =>
      active && mode && token
        ? { baseUrl: active, mode, token, ...(username ? { username } : {}) }
        : null,
    [active, mode, token, username],
  );
  const lastLogin = useMemo<LastLogin | null>(
    () => (active && mode ? { baseUrl: active, mode, username } : null),
    [active, mode, username],
  );
  const serverList = useMemo<Server[]>(
    () =>
      servers.map((s) => ({
        ...s,
        connected: tokens.has(s.baseUrl),
        expired: expired.has(s.baseUrl),
      })),
    [servers, tokens, expired],
  );
  const sessionExpired = !session && active !== null && expired.has(active);

  const value = useMemo<AuthState>(
    () => ({
      session,
      isRestoring,
      servers: serverList,
      activeBaseUrl: active,
      lastLogin,
      sessionExpired,
      signIn,
      signOut,
      switchServer,
      removeServer,
      renameServer,
    }),
    [
      session,
      isRestoring,
      serverList,
      active,
      lastLogin,
      sessionExpired,
      signIn,
      signOut,
      switchServer,
      removeServer,
      renameServer,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>.');
  return ctx;
}
