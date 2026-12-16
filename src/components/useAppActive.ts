import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

function subscribe(onChange: () => void) {
  const subscription = AppState.addEventListener('change', onChange);
  return () => subscription.remove();
}

// Anything but the background counts: at launch the state can still read
// `unknown`, and `inactive` (app switcher, incoming call) is brief.
function isActive() {
  return AppState.currentState !== 'background';
}

/**
 * Whether the app is in the foreground. Android keeps timers running for a
 * while once the app is left: polling stops on this rather than on the OS
 * suspending it.
 */
export function useAppActive(): boolean {
  return useSyncExternalStore(subscribe, isActive);
}
