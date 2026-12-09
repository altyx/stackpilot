import { useRouter } from 'expo-router';
import { useAuth, type Server } from '../auth/AuthContext';

/**
 * Server changes, with the navigation that goes with them. A server's
 * screens are never kept under another's: changing server returns to the
 * root, which drops the drawer and its history, then opens the new server's
 * home like at startup.
 */
export function useServerNavigation() {
  const { activeBaseUrl, switchServer, signOut, removeServer } = useAuth();
  const router = useRouter();

  function goHome() {
    if (router.canDismiss()) router.dismissAll();
    // `/` is a root route: replacing the drawer with it discards the drawer's
    // whole state, unlike a navigation to one of its own screens.
    router.replace('/');
  }

  /**
   * Opens a server: right away if signed in, through its sign-in form
   * otherwise. The auth actions apply their change before their first await,
   * so navigating right after the call happens in the same pass.
   */
  function openServer(server: Server): Promise<void> {
    if (!server.connected) {
      router.push({ pathname: '/add-server', params: { baseUrl: server.baseUrl } });
      return Promise.resolve();
    }
    if (server.baseUrl === activeBaseUrl) return Promise.resolve();
    const done = switchServer(server.baseUrl);
    goHome();
    return done;
  }

  /** Signs out of a server, the active one by default. */
  function signOutOf(baseUrl: string | null = activeBaseUrl): Promise<void> {
    if (!baseUrl) return Promise.resolve();
    const done = signOut(baseUrl);
    if (baseUrl === activeBaseUrl) goHome();
    return done;
  }

  function remove(baseUrl: string): Promise<void> {
    const done = removeServer(baseUrl);
    if (baseUrl === activeBaseUrl) goHome();
    return done;
  }

  return { goHome, openServer, signOut: signOutOf, remove };
}
