import { Alert } from 'react-native';
import { QueryClient } from '@tanstack/react-query';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import SettingsScreen from '../app/(drawer)/settings';
import i18n from '../src/i18n';
import { memory } from '../src/testing/secureStoreMock';
import { createTestLayout } from '../src/testing/TestLayout';

jest.mock(
  'expo-secure-store',
  () =>
    jest.requireActual<typeof import('../src/testing/secureStoreMock')>(
      '../src/testing/secureStoreMock',
    ).secureStoreMock,
);

jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  authenticateAsync: jest.fn(),
  getEnrolledLevelAsync: jest.fn(),
}));

beforeEach(() => memory.clear());
afterEach(() => i18n.changeLanguage('en'));

describe('settings screen', () => {
  it('switches the interface to French and keeps the choice', async () => {
    const queryClient = new QueryClient();
    renderRouter(
      { _layout: createTestLayout(queryClient), settings: SettingsScreen },
      { initialUrl: '/settings' },
    );

    fireEvent.press(await screen.findByRole('button', { name: 'Language, English' }));
    fireEvent.press(await screen.findByRole('radio', { name: 'Français' }));

    expect(await screen.findByRole('button', { name: 'Langue, Français' })).toBeOnTheScreen();
    expect(screen.getByText('Toutes les 15 secondes')).toBeOnTheScreen();
    expect(memory.get('app.settings')).toContain('"language":"fr"');
  });

  describe('app lock', () => {
    function renderSettings() {
      renderRouter(
        { _layout: createTestLayout(new QueryClient()), settings: SettingsScreen },
        { initialUrl: '/settings' },
      );
    }

    it('turns on only once the user confirmed it works, and off again', async () => {
      jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValue(2);
      jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: true });
      renderSettings();

      const toggle = await screen.findByRole('switch', { name: 'Lock the app' });
      fireEvent(toggle, 'valueChange', true);

      await waitFor(() => expect(memory.get('app.settings')).toContain('"appLock":true'));
      expect(LocalAuthentication.authenticateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ promptMessage: "Confirm it's you to lock StackPilot" }),
      );
      expect(screen.getByRole('switch', { name: 'Lock the app' })).toHaveProp('value', true);

      fireEvent(screen.getByRole('switch', { name: 'Lock the app' }), 'valueChange', false);
      await waitFor(() => expect(memory.get('app.settings')).toContain('"appLock":false'));
    });

    it('stays off on a device without a screen lock', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValue(0);
      renderSettings();

      const toggle = await screen.findByRole('switch', { name: 'Lock the app' });
      fireEvent(toggle, 'valueChange', true);

      await waitFor(() =>
        expect(alert).toHaveBeenCalledWith(
          'No screen lock on this device',
          'First set a passcode, Face ID or a fingerprint in the device settings.',
        ),
      );
      expect(LocalAuthentication.authenticateAsync).not.toHaveBeenCalled();
      expect(screen.getByRole('switch', { name: 'Lock the app' })).toHaveProp('value', false);
      expect(memory.get('app.settings') ?? '').not.toContain('"appLock":true');
    });

    it('stays off when the device refuses to store the choice', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValue(2);
      jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: true });
      renderSettings();

      const toggle = await screen.findByRole('switch', { name: 'Lock the app' });
      jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('keychain'));
      fireEvent(toggle, 'valueChange', true);

      await waitFor(() =>
        expect(alert).toHaveBeenCalledWith(
          'Lock not turned on',
          "The setting couldn't be saved on this device. Try again.",
        ),
      );
      expect(screen.getByRole('switch', { name: 'Lock the app' })).toHaveProp('value', false);
    });
  });
});
