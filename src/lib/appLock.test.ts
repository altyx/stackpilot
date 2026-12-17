import { RELOCK_AFTER_MS, shouldRelock, unlockOutcome } from './appLock';

describe('shouldRelock', () => {
  it('relocks only after the grace period in the background', () => {
    expect(shouldRelock(null, 1_000_000)).toBe(false);
    expect(shouldRelock(1_000_000, 1_000_000 + RELOCK_AFTER_MS - 1)).toBe(false);
    expect(shouldRelock(1_000_000, 1_000_000 + RELOCK_AFTER_MS)).toBe(true);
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
