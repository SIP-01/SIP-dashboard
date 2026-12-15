import { useContext } from 'react';
import { RelayConfigContext } from '@/contexts/relayConfigContext';

export function useRelayConfig() {
  const ctx = useContext(RelayConfigContext);
  if (!ctx) throw new Error('useRelayConfig must be used inside RelayConfigProvider');
  return ctx;
}
