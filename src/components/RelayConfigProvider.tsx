import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { RelayConfigContext } from '@/contexts/relayConfigContext';
import {
  BUILTIN_RELAY_URLS,
  DEFAULT_APP_RELAYS,
  normalizeRelayUrl,
  type AppRelay,
} from '@/lib/relayConfig';

const LS_KEY = 'sipdash:app-relays:v1';

function readStored(): AppRelay[] | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (relay): relay is AppRelay =>
        typeof relay === 'object' &&
        relay !== null &&
        typeof (relay as AppRelay).url === 'string' &&
        typeof (relay as AppRelay).read === 'boolean',
    );
  } catch {
    return null;
  }
}

function writeStored(relays: AppRelay[]): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(relays));
  } catch {
    // Storage unavailable — configuration remains session-only.
  }
}

export function RelayConfigProvider({ children }: { children: ReactNode }) {
  const [relays, setRelays] = useState<AppRelay[]>(() => readStored() ?? DEFAULT_APP_RELAYS);

  const save = useCallback((next: AppRelay[]) => {
    setRelays(next);
    writeStored(next);
  }, []);

  const addRelay = useCallback((input: string) => {
    const normalized = normalizeRelayUrl(input);
    if (!normalized) return { ok: false, reason: 'invalid URL — use wss://relay.example.com' };
    if (relays.some((relay) => relay.url === normalized)) {
      return { ok: false, reason: 'already in the list' };
    }
    save([...relays, { url: normalized, read: true }]);
    return { ok: true };
  }, [relays, save]);

  const removeRelay = useCallback(
    (url: string) => save(relays.filter((relay) => relay.url !== url)),
    [relays, save],
  );

  const toggleRelay = useCallback(
    (url: string) => save(relays.map((relay) => (
      relay.url === url ? { ...relay, read: !relay.read } : relay
    ))),
    [relays, save],
  );

  const resetDefaults = useCallback(() => save(DEFAULT_APP_RELAYS), [save]);

  const value = useMemo(() => {
    const readUrls = relays.filter((relay) => relay.read).map((relay) => relay.url);
    const isCustomized =
      relays.length !== DEFAULT_APP_RELAYS.length ||
      relays.some((relay) => !BUILTIN_RELAY_URLS.has(relay.url) || !relay.read);
    return { relays, readUrls, isCustomized, addRelay, removeRelay, toggleRelay, resetDefaults };
  }, [relays, addRelay, removeRelay, toggleRelay, resetDefaults]);

  return <RelayConfigContext.Provider value={value}>{children}</RelayConfigContext.Provider>;
}
