import type { LocalAuthenticationResult } from 'expo-local-authentication';

/**
 * Time the app may spend in the background before it locks again. Opening a
 * port in the browser or reporting a problem on GitHub leaves the app for a
 * few seconds: asking for Face ID on every return would wear the lock out.
 */
export const RELOCK_AFTER_MS = 30_000;

/**
 * A moment read on two clocks. The wall clock keeps counting while the device
 * sleeps, but anyone holding the unlocked device can set it back; the uptime
 * clock can't be set, but may pause while the device sleeps.
 */
export interface Instant {
  wall: number;
  uptime: number;
}

export function now(): Instant {
  return { wall: Date.now(), uptime: performance.now() };
}

/**
 * Whether the app, back in the foreground, must ask to be unlocked again:
 * either clock past the grace period is enough, and a wall clock running
 * backwards counts as tampering.
 */
export function shouldRelock(left: Instant | null, back: Instant): boolean {
  if (left === null) return false;
  const wall = back.wall - left.wall;
  return wall < 0 || wall >= RELOCK_AFTER_MS || back.uptime - left.uptime >= RELOCK_AFTER_MS;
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
