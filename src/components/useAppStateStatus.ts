import { useSyncExternalStore } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

function subscribe(onChange: () => void) {
  const subscription = AppState.addEventListener('change', onChange);
  return () => subscription.remove();
}

function current(): AppStateStatus {
  return AppState.currentState;
}

/**
 * The raw app state, `inactive` included: unlike `useAppActive`, the app lock
 * must react to the app switcher, whose snapshot is taken while inactive on iOS.
 */
export function useAppStateStatus(): AppStateStatus {
  return useSyncExternalStore(subscribe, current);
}
