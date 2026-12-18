import { AppState, BackHandler, Text, type AppStateStatus } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BottomSheet } from '../components/BottomSheet';
import { ThemeProvider } from '../components/ThemeProvider';
import { RELOCK_AFTER_MS } from '../lib/appLock';
import { SettingsProvider } from '../settings/SettingsContext';
import { memory } from '../testing/secureStoreMock';
import { AppLockProvider } from './AppLockContext';

jest.mock(
  'expo-secure-store',
  () =>
    jest.requireActual<typeof import('../testing/secureStoreMock')>('../testing/secureStoreMock')
      .secureStoreMock,
);

jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  authenticateAsync: jest.fn(),
  getEnrolledLevelAsync: jest.fn(),
}));

const authenticate = jest.mocked(LocalAuthentication.authenticateAsync);
const enrolledLevel = jest.mocked(LocalAuthentication.getEnrolledLevelAsync);

let listeners: ((state: AppStateStatus) => void)[] = [];

/** Moves the app to `state`, as the system would. */
function moveTo(state: AppStateStatus) {
  act(() => {
    AppState.currentState = state;
    for (const listener of listeners) listener(state);
  });
}

beforeEach(() => {
  memory.clear();
  listeners = [];
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener);
    return {
      remove: () => {
        listeners = listeners.filter((other) => other !== listener);
      },
    };
  });
});

afterEach(() => jest.restoreAllMocks());

/**
 * Holds the next prompt open until the returned function answers it, so the
 * test sees the lock screen before it goes.
 */
function nextPrompt() {
  let settle: (result: LocalAuthentication.LocalAuthenticationResult) => void = () => {};
  authenticate.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  );
  return async (result: LocalAuthentication.LocalAuthenticationResult) => {
    settle(result);
    await flushPrompt();
  };
}

/** Lets the deferred automatic prompt start, or an answered one settle. */
async function flushPrompt() {
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

function renderApp({ locked, sheet = false }: { locked: boolean; sheet?: boolean }) {
  memory.set('app.settings', JSON.stringify({ appLock: locked }));
  render(
    <SettingsProvider>
      <ThemeProvider>
        <AppLockProvider>
          <Text>Containers</Text>
          <BottomSheet visible={sheet} onRequestClose={() => {}}>
            <Text>Delete this container?</Text>
          </BottomSheet>
        </AppLockProvider>
      </ThemeProvider>
    </SettingsProvider>,
  );
}

describe('AppLockProvider', () => {
  it('shows the app straight away when the lock is off', async () => {
    renderApp({ locked: false });
    expect(await screen.findByText('Containers')).toBeOnTheScreen();
    expect(screen.queryByText('StackPilot is locked')).toBeNull();
    expect(authenticate).not.toHaveBeenCalled();
  });

  it('asks to unlock at launch, then shows the app', async () => {
    const answer = nextPrompt();
    renderApp({ locked: true });

    expect(await screen.findByText('StackPilot is locked')).toBeOnTheScreen();
    // The screens underneath are kept away from screen readers meanwhile.
    expect(screen.queryByText('Containers')).toBeNull();
    await flushPrompt();
    expect(authenticate).toHaveBeenCalledWith(
      expect.objectContaining({ promptMessage: 'Unlock StackPilot' }),
    );

    await answer({ success: true });
    expect(screen.getByText('Containers')).toBeOnTheScreen();
    expect(screen.queryByText('StackPilot is locked')).toBeNull();
  });

  it('stays locked after a dismissed prompt, without asking again by itself', async () => {
    const answer = nextPrompt();
    renderApp({ locked: true });
    await screen.findByText('StackPilot is locked');
    await flushPrompt();
    await answer({ success: false, error: 'user_cancel' });

    // Dismissing Face ID makes the app inactive, then active again on iOS.
    moveTo('inactive');
    moveTo('active');
    await flushPrompt();
    expect(authenticate).toHaveBeenCalledTimes(1);
    expect(screen.getByText('StackPilot is locked')).toBeOnTheScreen();

    authenticate.mockResolvedValue({ success: true });
    fireEvent.press(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByText('Containers')).toBeOnTheScreen();
  });

  it('explains a lockout', async () => {
    authenticate.mockResolvedValue({ success: false, error: 'lockout' });
    renderApp({ locked: true });
    expect(
      await screen.findByText(
        'Too many attempts. Unlock your device with its passcode, then try again.',
      ),
    ).toBeOnTheScreen();
  });

  it('lets the user in once the device has no screen lock left', async () => {
    const answer = nextPrompt();
    renderApp({ locked: true });
    await screen.findByText('StackPilot is locked');
    await flushPrompt();
    enrolledLevel.mockResolvedValue(LocalAuthentication.SecurityLevel.NONE);
    await answer({ success: false, error: 'passcode_not_set' });
    expect(screen.getByText('Containers')).toBeOnTheScreen();
  });

  it('stays locked when the sensor is only unavailable for now', async () => {
    const answer = nextPrompt();
    renderApp({ locked: true });
    await screen.findByText('StackPilot is locked');
    await flushPrompt();
    // Android reports a busy sensor this way, while the device keeps its PIN.
    enrolledLevel.mockResolvedValue(LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG);
    await answer({ success: false, error: 'not_available' });
    expect(screen.getByText('StackPilot is locked')).toBeOnTheScreen();
    expect(screen.getByText("Couldn't confirm it's you. Try again.")).toBeOnTheScreen();
  });

  it('keeps an open sheet off the lock screen until unlocked', async () => {
    const answer = nextPrompt();
    renderApp({ locked: true, sheet: true });
    await screen.findByText('StackPilot is locked');
    // A modal sits above everything: hidden, not merely covered.
    expect(
      screen.queryByText('Delete this container?', { includeHiddenElements: true }),
    ).toBeNull();
    await flushPrompt();
    await answer({ success: true });
    expect(screen.getByText('Delete this container?')).toBeOnTheScreen();
  });

  it('locks again only after a long enough time in the background', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    // The uptime clock stands still: only the wall clock tells the time away.
    jest.spyOn(performance, 'now').mockReturnValue(0);
    const first = nextPrompt();
    renderApp({ locked: true });
    await screen.findByText('StackPilot is locked');
    await flushPrompt();
    await first({ success: true });

    moveTo('background');
    now.mockReturnValue(1_000_000 + RELOCK_AFTER_MS - 1);
    moveTo('active');
    expect(screen.getByText('Containers')).toBeOnTheScreen();

    const second = nextPrompt();
    moveTo('background');
    now.mockReturnValue(1_000_000 + 2 * RELOCK_AFTER_MS);
    moveTo('active');
    expect(screen.getByText('StackPilot is locked')).toBeOnTheScreen();
    await flushPrompt();
    await second({ success: true });
    expect(screen.getByText('Containers')).toBeOnTheScreen();
    expect(authenticate).toHaveBeenCalledTimes(2);
  });

  it('keeps Android Back from reaching the screens under the lock', async () => {
    const answer = nextPrompt();
    type BackListener = Parameters<typeof BackHandler.addEventListener>[1];
    const handlers: BackListener[] = [];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      handlers.push(handler);
      return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
    });
    renderApp({ locked: true });
    await screen.findByText('StackPilot is locked');
    const press: Parameters<BackListener>[0] = { type: 'hardwareBackPress', timeStamp: 0 };
    expect(handlers.map((handler) => handler(press))).toEqual([true]);

    await flushPrompt();
    await answer({ success: true });
    expect(handlers).toEqual([]);
  });
});
