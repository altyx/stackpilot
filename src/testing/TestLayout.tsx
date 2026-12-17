import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Slot, Stack } from 'expo-router';
import { AuthProvider } from '../auth/AuthContext';
import { LanguageProvider } from '../components/LanguageProvider';
import { ThemeProvider } from '../components/ThemeProvider';
import { AppLockProvider } from '../lock/AppLockContext';
import { CurrentEndpointProvider } from '../navigation/CurrentEndpoint';
import { SettingsProvider } from '../settings/SettingsContext';
import { instanceScope } from '../lib/instanceScope';
import { memory } from './secureStoreMock';

/**
 * Root layout for screen tests under `renderRouter`: the app's providers,
 * minus the navigator. Tests mock `expo-secure-store` with `secureStoreMock`
 * and seed a session with `seedSession` so `AuthProvider` restores it.
 *
 * `withHeader` renders a real stack instead of a bare slot, for screens whose
 * header carries controls (`headerRight`): a slot draws no header.
 */
export function createTestLayout(queryClient: QueryClient, { withHeader = false } = {}) {
  return function TestLayout() {
    return (
      <QueryClientProvider client={queryClient}>
        <SettingsProvider>
          <LanguageProvider>
            <ThemeProvider>
              <AppLockProvider>
                <AuthProvider>
                  <CurrentEndpointProvider>
                    {withHeader ? <Stack /> : <Slot />}
                  </CurrentEndpointProvider>
                </AuthProvider>
              </AppLockProvider>
            </ThemeProvider>
          </LanguageProvider>
        </SettingsProvider>
      </QueryClientProvider>
    );
  };
}

/**
 * Signs in to one server, as `AuthProvider` stores it. The instance id is
 * set, so the provider asks the (usually mocked) API for nothing.
 */
export function seedSession(): void {
  const baseUrl = 'https://portainer.lan';
  memory.set(
    'portainer.servers',
    JSON.stringify([{ baseUrl, mode: 'apiKey', instanceId: 'instance-lan' }]),
  );
  memory.set('portainer.activeServer', baseUrl);
  memory.set(`portainer.token.${instanceScope(baseUrl)}`, 'ptr_x');
}
