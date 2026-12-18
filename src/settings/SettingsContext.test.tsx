import * as SecureStore from 'expo-secure-store';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { memory } from '../testing/secureStoreMock';
import { SettingsProvider, useSettings } from './SettingsContext';

jest.mock(
  'expo-secure-store',
  () =>
    jest.requireActual<typeof import('../testing/secureStoreMock')>('../testing/secureStoreMock')
      .secureStoreMock,
);

beforeEach(() => memory.clear());

describe('SettingsProvider', () => {
  it('stores choices in the order they were made, however long each write takes', async () => {
    let releaseFirst = () => {};
    jest.mocked(SecureStore.setItemAsync).mockImplementationOnce(
      (key, value) =>
        new Promise<void>((resolve) => {
          releaseFirst = () => {
            memory.set(key, value);
            resolve();
          };
        }),
    );
    const { result } = renderHook(() => useSettings(), { wrapper: SettingsProvider });
    await waitFor(() => expect(result.current.loaded).toBe(true));

    act(() => result.current.update({ appearance: 'dark' }));
    let saved: Promise<void> = Promise.resolve();
    act(() => {
      saved = result.current.persist({ appLock: true });
    });
    // The slow first write lands now: it must not undo the lock stored after it.
    await waitFor(() => expect(SecureStore.setItemAsync).toHaveBeenCalled());
    releaseFirst();
    await act(() => saved);

    expect(JSON.parse(memory.get('app.settings') ?? '{}')).toMatchObject({
      appearance: 'dark',
      appLock: true,
    });
  });
});
