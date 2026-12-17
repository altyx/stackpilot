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
import { AppState, StyleSheet, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { useTranslation } from 'react-i18next';
import { LockScreen } from '../components/LockScreen';
import { useAppStateStatus } from '../components/useAppStateStatus';
import { shouldRelock, unlockOutcome, type UnlockOutcome } from '../lib/appLock';
import { useSettings } from '../settings/SettingsContext';
import { createStyles } from '../theme';

/** What turning the lock on gave: it is only on once the user proved it works. */
export type EnableOutcome = 'enabled' | 'unavailable' | 'cancelled' | 'failed';

interface AppLockState {
  /** Asks for Face ID, a fingerprint or the passcode, then turns the lock on. */
  enable: () => Promise<EnableOutcome>;
  disable: () => void;
}

const AppLockContext = createContext<AppLockState | null>(null);

type Status = 'pending' | 'locked' | 'unlocked';

/**
 * Covers the app with a lock screen at launch, and on coming back after
 * `RELOCK_AFTER_MS` in the background, when the lock is on. The screens stay
 * mounted underneath: unlocking finds the user where they left off, and a
 * notification tapped while locked has already opened its container.
 */
export function AppLockProvider({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { settings, loaded, update } = useSettings();
  const enabled = settings.appLock;
  const appState = useAppStateStatus();

  const [status, setStatus] = useState<Status>('pending');
  // Whether the current lock already prompted on its own: a dismissed prompt
  // brings the app back to `active` on iOS, and must not reopen itself.
  const [prompted, setPrompted] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);
  const [error, setError] = useState<'lockout' | 'failed' | null>(null);
  const busy = useRef(false);
  const backgroundedAt = useRef<number | null>(null);

  // Settings are read from the keychain once: until then, nothing says
  // whether the app may show.
  if (status === 'pending' && loaded) setStatus(enabled ? 'locked' : 'unlocked');

  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        // The device passcode screen on Android is another activity: going
        // there mustn't count as leaving the app.
        if (!busy.current) backgroundedAt.current = Date.now();
      } else if (next === 'active') {
        if (shouldRelock(backgroundedAt.current, Date.now())) {
          setStatus('locked');
          setPrompted(false);
          setError(null);
        }
        backgroundedAt.current = null;
      }
    });
    return () => subscription.remove();
  }, [enabled]);

  const authenticate = useCallback(
    async (promptMessage: string): Promise<UnlockOutcome> => {
      busy.current = true;
      setAuthenticating(true);
      try {
        // The device passcode stays allowed: without it, a failing sensor or
        // a wet finger would leave no way in.
        const result = await LocalAuthentication.authenticateAsync({
          promptMessage,
          cancelLabel: t('common.cancel'),
        });
        return unlockOutcome(result);
      } catch {
        return 'failed';
      } finally {
        busy.current = false;
        setAuthenticating(false);
      }
    },
    [t],
  );

  const unlock = useCallback(async () => {
    if (busy.current) return;
    setPrompted(true);
    setError(null);
    const outcome = await authenticate(t('lock.prompt'));
    if (outcome === 'unlocked' || outcome === 'unavailable') {
      setStatus('unlocked');
      backgroundedAt.current = null;
    } else if (outcome === 'lockout' || outcome === 'failed') {
      setError(outcome);
    }
  }, [authenticate, t]);

  // iOS refuses a prompt while the app is inactive or in the background.
  const foreground = appState !== 'background' && appState !== 'inactive';
  useEffect(() => {
    if (status !== 'locked' || !foreground || prompted) return;
    // Deferred so the lock screen is drawn before the system prompt covers it.
    const timer = setTimeout(() => void unlock(), 0);
    return () => clearTimeout(timer);
  }, [status, foreground, prompted, unlock]);

  const enable = useCallback(async (): Promise<EnableOutcome> => {
    if (busy.current) return 'cancelled';
    const level = await LocalAuthentication.getEnrolledLevelAsync().catch(
      () => LocalAuthentication.SecurityLevel.NONE,
    );
    if (level === LocalAuthentication.SecurityLevel.NONE) return 'unavailable';
    const outcome = await authenticate(t('lock.enablePrompt'));
    switch (outcome) {
      case 'unlocked':
        update({ appLock: true });
        return 'enabled';
      case 'unavailable':
      case 'cancelled':
        return outcome;
      default:
        return 'failed';
    }
  }, [authenticate, t, update]);

  const disable = useCallback(() => update({ appLock: false }), [update]);

  const value = useMemo<AppLockState>(() => ({ enable, disable }), [enable, disable]);

  const locked = status === 'locked';
  // The app switcher shows a snapshot of the last screen: hidden as well.
  const covered =
    status === 'pending' || (enabled && !foreground && !authenticating && status === 'unlocked');

  return (
    <AppLockContext.Provider value={value}>
      <View
        style={styles.root}
        accessibilityElementsHidden={locked}
        importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {locked ? (
        <LockScreen
          busy={authenticating}
          error={error}
          onUnlock={() => void unlock()}
          style={StyleSheet.absoluteFill}
        />
      ) : covered ? (
        <View style={[StyleSheet.absoluteFill, styles.cover]} />
      ) : null}
    </AppLockContext.Provider>
  );
}

export function useAppLock(): AppLockState {
  const ctx = useContext(AppLockContext);
  if (!ctx) throw new Error('useAppLock must be used within <AppLockProvider>.');
  return ctx;
}

const useStyles = createStyles((theme) => ({
  root: { flex: 1 },
  cover: { backgroundColor: theme.colors.bg },
}));
