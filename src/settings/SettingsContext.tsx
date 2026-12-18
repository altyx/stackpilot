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
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from './storage';

interface SettingsState {
  settings: Settings;
  /**
   * Whether the stored settings have been read. Most preferences can show
   * their default meanwhile; the app lock can't, or the first screen would
   * appear before the lock.
   */
  loaded: boolean;
  update: (patch: Partial<Settings>) => void;
  /**
   * Same as `update`, for a preference whose loss would matter: resolves
   * once it is stored, rejects if the keychain refused it.
   */
  persist: (patch: Partial<Settings>) => Promise<void>;
}

const SettingsContext = createContext<SettingsState | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  // Default values apply while the stored ones are re-read: a display
  // preference doesn't justify delaying the first screen.
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const current = useRef(settings);
  const changed = useRef(false);
  // Each write stores the whole snapshot: queued, so a slow earlier one can't
  // land last and undo a later choice, the app lock included.
  const writes = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    void loadSettings().then((stored) => {
      if (cancelled) return;
      setLoaded(true);
      // A setting changed while re-reading is more recent than the re-read.
      if (changed.current) return;
      current.current = stored;
      setSettings(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback((patch: Partial<Settings>) => {
    changed.current = true;
    const next = { ...current.current, ...patch };
    current.current = next;
    setSettings(next);
    const write = writes.current.catch(() => {}).then(() => saveSettings(next));
    writes.current = write;
    return write;
  }, []);

  const update = useCallback(
    (patch: Partial<Settings>) => {
      persist(patch).catch(() => {
        // The setting stays applied for this session: nothing to tell the
        // user, who can't do anything about it anyway.
      });
    },
    [persist],
  );

  const value = useMemo<SettingsState>(
    () => ({ settings, loaded, update, persist }),
    [settings, loaded, update, persist],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsState {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within <SettingsProvider>.');
  return ctx;
}
