import type { LocalAuthenticationResult } from 'expo-local-authentication';

/**
 * Time the app may spend in the background before it locks again. Opening a
 * port in the browser or reporting a problem on GitHub leaves the app for a
 * few seconds: asking for Face ID on every return would wear the lock out.
 */
export const RELOCK_AFTER_MS = 30_000;

/** Whether the app, back in the foreground, must ask to be unlocked again. */
export function shouldRelock(backgroundedAt: number | null, now: number): boolean {
  return backgroundedAt !== null && now - backgroundedAt >= RELOCK_AFTER_MS;
}

/**
 * What an authentication attempt means for the lock:
 * - `unlocked`: the user proved it's them;
 * - `unavailable`: the device no longer has any passcode or biometrics, so
 *   the system can't check anything. Keeping the app locked then would shut
 *   the user out for good (on iOS, the setting survives a reinstall);
 * - `cancelled`: dismissed by the user or the system, nothing to report;
 * - `lockout`: too many failures, the system wants the device passcode first;
 * - `failed`: anything else.
 */
export type UnlockOutcome = 'unlocked' | 'unavailable' | 'cancelled' | 'lockout' | 'failed';

export function unlockOutcome(result: LocalAuthenticationResult): UnlockOutcome {
  if (result.success) return 'unlocked';
  switch (result.error) {
    case 'not_enrolled':
    case 'not_available':
    case 'passcode_not_set':
      return 'unavailable';
    case 'user_cancel':
    case 'system_cancel':
    case 'app_cancel':
    case 'user_fallback':
      return 'cancelled';
    case 'lockout':
      return 'lockout';
    default:
      return 'failed';
  }
}
