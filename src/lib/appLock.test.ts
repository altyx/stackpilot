import { RELOCK_AFTER_MS, shouldRelock, unlockOutcome } from './appLock';

describe('shouldRelock', () => {
  const left = { wall: 1_000_000, uptime: 5_000 };
  const after = (wall: number, uptime: number) => ({
    wall: left.wall + wall,
    uptime: left.uptime + uptime,
  });

  it('relocks only after the grace period in the background', () => {
    expect(shouldRelock(null, after(RELOCK_AFTER_MS, RELOCK_AFTER_MS))).toBe(false);
    expect(shouldRelock(left, after(RELOCK_AFTER_MS - 1, RELOCK_AFTER_MS - 1))).toBe(false);
    expect(shouldRelock(left, after(RELOCK_AFTER_MS, RELOCK_AFTER_MS))).toBe(true);
  });

  it('counts the time the device slept, which the uptime clock may skip', () => {
    expect(shouldRelock(left, after(10 * 60_000, 1_000))).toBe(true);
  });

  it('is not fooled by a wall clock set back', () => {
    // Set back just enough to look recent: the uptime clock still saw an hour.
    expect(shouldRelock(left, after(5_000, 60 * 60_000))).toBe(true);
    // Set back past the moment the app was left.
    expect(shouldRelock(left, after(-60_000, 1_000))).toBe(true);
  });
});

describe('unlockOutcome', () => {
  it('unlocks on success', () => {
    expect(unlockOutcome({ success: true })).toBe('unlocked');
  });

  it('lets the user in once the device has no lock left to check', () => {
    expect(unlockOutcome({ success: false, error: 'not_enrolled' })).toBe('unavailable');
    expect(unlockOutcome({ success: false, error: 'passcode_not_set' })).toBe('unavailable');
    expect(unlockOutcome({ success: false, error: 'not_available' })).toBe('unavailable');
  });

  it('reports nothing for a dismissed prompt', () => {
    expect(unlockOutcome({ success: false, error: 'user_cancel' })).toBe('cancelled');
    expect(unlockOutcome({ success: false, error: 'system_cancel' })).toBe('cancelled');
    expect(unlockOutcome({ success: false, error: 'app_cancel' })).toBe('cancelled');
  });

  it('tells a lockout apart from other failures', () => {
    expect(unlockOutcome({ success: false, error: 'lockout' })).toBe('lockout');
    expect(unlockOutcome({ success: false, error: 'authentication_failed' })).toBe('failed');
    expect(unlockOutcome({ success: false, error: 'unknown' })).toBe('failed');
  });
});
