import { OBSERVATION_RELAYS } from '@/lib/sip01';

export interface AppRelay {
  url: string;
  read: boolean;
}

/** Normalize a relay URL: ws/wss only, trailing slash on bare hosts. */
export function normalizeRelayUrl(input: string): string | null {
  let url = input.trim();
  if (!url) return null;
  if (!url.startsWith('ws://') && !url.startsWith('wss://')) {
    url = `wss://${url}`;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') return null;
    const path = parsed.pathname === '/' ? '/' : parsed.pathname;
    return `${parsed.protocol}//${parsed.host}${path}`;
  } catch {
    return null;
  }
}

export function renderRelayUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'wss:' || parsed.protocol === 'ws:') {
      return parsed.pathname === '/' ? parsed.host : parsed.host + parsed.pathname;
    }
    return parsed.href;
  } catch {
    return url;
  }
}

/** The shipped default — the full ecosystem read set. */
export const DEFAULT_APP_RELAYS: AppRelay[] = OBSERVATION_RELAYS.map((url) => ({
  url,
  read: true,
}));

/** URLs that ship with the dashboard (shown as "built-in" in Settings). */
export const BUILTIN_RELAY_URLS = new Set(OBSERVATION_RELAYS);
