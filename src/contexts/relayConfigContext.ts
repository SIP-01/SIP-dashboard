import { createContext } from 'react';
import type { AppRelay } from '@/lib/relayConfig';

export interface RelayConfig {
  relays: AppRelay[];
  /** URLs with read=true — what the stats hook consumes. */
  readUrls: string[];
  isCustomized: boolean;
  addRelay: (input: string) => { ok: boolean; reason?: string };
  removeRelay: (url: string) => void;
  toggleRelay: (url: string) => void;
  resetDefaults: () => void;
}

export const RelayConfigContext = createContext<RelayConfig | null>(null);
