import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { useRouter, useSegments, type Href } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { alertTarget } from '../lib/servers';
import { useServerNavigation } from '../navigation/useServerNavigation';
import { readAlertPayload } from './push';

/**
 * Opens the relevant container when the user taps an alert, on the server
 * the alert comes from.
 *
 * `useLastNotificationResponse` also covers cold start: an app launched from
 * a notification gets the response on the very first render. We remember the
 * id already handled, otherwise every re-render would re-trigger the navigation.
 * An alert from a server that's signed out waits: it opens once signed in.
 */
export function usePushNavigation(): void {
  const response = Notifications.useLastNotificationResponse();
  const router = useRouter();
  const segments = useSegments();
  const { isRestoring, servers, activeBaseUrl, session } = useAuth();
  const { openServer } = useServerNavigation();
  const handled = useRef<string | null>(null);
  // Container to open once the other server's home is on screen: opened
  // earlier, it would sit on the previous server's drawer, which the server
  // change replaces.
  const pending = useRef<{ baseUrl: string; href: Href } | null>(null);

  useEffect(() => {
    if (!response || isRestoring) return;

    const id = response.notification.request.identifier;
    if (handled.current === id) return;

    const payload = readAlertPayload(response.notification.request.content.data);
    if (!payload) return;

    const connected = new Set(servers.filter((s) => s.connected).map((s) => s.baseUrl));
    const target = alertTarget(payload.instanceId, servers, connected, activeBaseUrl);
    if (target.kind === 'signedOut') return;
    if (target.kind === 'unknown') {
      // Without an instance id, the alert waits for a session, as before;
      // with one nobody knows, it never belongs to a server here.
      if (payload.instanceId) handled.current = id;
      return;
    }

    handled.current = id;
    const href: Href = `/endpoints/${payload.endpointId}/containers/${payload.containerId}`;
    if (target.baseUrl === activeBaseUrl) {
      router.push(href);
      return;
    }
    const server = servers.find((s) => s.baseUrl === target.baseUrl);
    if (!server) return;
    void openServer(server);
    pending.current = { baseUrl: target.baseUrl, href };
  }, [response, isRestoring, servers, activeBaseUrl, router, openServer]);

  useEffect(() => {
    const next = pending.current;
    if (!next || session?.baseUrl !== next.baseUrl || segments[0] !== '(drawer)') return;
    pending.current = null;
    router.push(next.href);
  }, [segments, session, router]);
}
