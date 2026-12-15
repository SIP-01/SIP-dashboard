/**
 * Search/index relay discovery.
 *
 * Candidate sources:
 *   1. 0xNostr-Relay-Finder's versioned public relay-evidence feed.
 *   2. NIP-66 kind:30166 relay-monitor announcements.
 *   3. A small built-in seed set.
 *
 * Every candidate is independently inspected by fetching its live NIP-11
 * document. NIP-11 fields remain advertisements, not proof of functional
 * NIP conformance. Nothing is added to the user's relay list automatically.
 */
import { SimplePool } from 'nostr-tools/pool';
import { SEARCH_RELAYS } from './sip01';
import { normalizeRelayUrl } from '@/hooks/useRelayConfig';

const MAX_CANDIDATES = 32;
const PROBE_BATCH = 8;
const PROBE_TIMEOUT_MS = 8_000;
const FINDER_FEED_TIMEOUT_MS = 7_000;
const FINDER_FEED_MAX_AGE_S = 24 * 60 * 60;
const FINDER_FEED_MAX_BYTES = 2 * 1024 * 1024;
const CORS_PROXY = 'https://proxy.shakespeare.diy/?url=';
const RELAY_FINDER_FEED_URL =
  'https://raw.githubusercontent.com/NostrDanish/0xNostr-Relay-Finder/main/public/relay-capabilities.json';

const SEED_CANDIDATES = ['wss://nostr.wine/'];
const NIP66_BOOTSTRAP = ['wss://relay.primal.net/', 'wss://relay.damus.io/'];

export type DiscoverySource = '0xrelay-finder' | 'nip-66' | 'built-in' | 'local-list';
export type RelayFinderFeedStatus = 'available' | 'stale' | 'unavailable';

export interface FinderRelayEvidence {
  monitorCount: number;
  lastSeenAt: number;
  uptime30dSampleRatio: number;
  medianOpenRttMs: number | null;
}

export interface InspectedRelay {
  url: string;
  /** NIP-11 advertises NIP-50; not a functional conformance result. */
  nip50: boolean;
  /** NIP-11 advertises uncaged_index.sip01; not a functional conformance result. */
  sip01: boolean;
  /** Time to fetch the NIP-11 document in milliseconds. */
  latencyMs: number;
  via: 'direct' | 'proxy';
  sources: DiscoverySource[];
  /** Last published Finder evidence, included for provenance only. */
  finderEvidence?: FinderRelayEvidence;
}

interface RelayInfoDoc {
  supported_nips?: unknown;
  uncaged_index?: { sip01?: unknown } | unknown;
}

interface FinderCandidate {
  url: string;
  advertisedNips: number[];
  sip01Advertised: boolean;
  evidence: FinderRelayEvidence;
}

interface FinderFeedResult {
  status: RelayFinderFeedStatus;
  generatedAt?: number;
  candidates: FinderCandidate[];
}

interface CandidateContext {
  sources: Set<DiscoverySource>;
  finderEvidence?: FinderRelayEvidence;
}

export interface DiscoveryResult {
  /** Candidates that returned a NIP-11 document advertising NIP-50 or SIP-01. */
  inspected: InspectedRelay[];
  /** Unique candidates probed, after the safety cap. */
  candidates: number;
  /** Candidates unreachable or without a relevant NIP-11 advertisement. */
  unavailable: number;
  relayFinderFeed: {
    status: RelayFinderFeedStatus;
    generatedAt?: number;
    candidates: number;
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

/** Reject obvious private/reserved destination literals before any HTTP probe. */
function isPublicRelayUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.test') ||
      host.endsWith('.invalid') ||
      host.endsWith('.example')
    ) return false;

    // Relay-discovery is client-side. Reject literal private/reserved IPv4
    // ranges; domain DNS is re-resolved by the browser and is not pinned here.
    const ipv4 = host.split('.').map(Number);
    if (ipv4.length === 4 && ipv4.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) {
      const [a, b] = ipv4;
      if (
        a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      ) return false;
    }
    // IPv6 loopback, unspecified, unique-local and link-local literals.
    if (
      host.includes(':') && (
        host === '::' ||
        host === '::1' ||
        host.startsWith('::ffff:') ||
        host.startsWith('fc') ||
        host.startsWith('fd') ||
        /^fe[89ab]/.test(host)
      )
    ) return false;
    return true;
  } catch {
    return false;
  }
}

function cleanNips(value: unknown): number[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((item): item is number =>
        typeof item === 'number' && Number.isInteger(item) && item >= 0,
      ))]
    : [];
}

/**
 * Read the Finder's public feed as a candidate source only. Invalid or stale
 * feeds degrade gracefully to NIP-66 + built-in discovery.
 */
export async function fetchRelayFinderCandidates(): Promise<FinderFeedResult> {
  try {
    const response = await fetch(RELAY_FINDER_FEED_URL, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(FINDER_FEED_TIMEOUT_MS),
    });
    if (!response.ok) return { status: 'unavailable', candidates: [] };

    const declaredLength = Number(response.headers.get('content-length') ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > FINDER_FEED_MAX_BYTES) {
      return { status: 'unavailable', candidates: [] };
    }
    const body = await response.text();
    if (body.length > FINDER_FEED_MAX_BYTES) return { status: 'unavailable', candidates: [] };
    const raw = asRecord(JSON.parse(body));
    if (
      !raw ||
      raw.source !== '0xNostr-Relay-Finder' ||
      raw.schemaVersion !== 1 ||
      typeof raw.generatedAt !== 'number' ||
      !Array.isArray(raw.relays)
    ) {
      return { status: 'unavailable', candidates: [] };
    }

    const nowS = Math.floor(Date.now() / 1000);
    const ageS = nowS - raw.generatedAt;
    if (raw.generatedAt <= 0 || ageS < -300 || ageS > FINDER_FEED_MAX_AGE_S) {
      return { status: 'stale', generatedAt: raw.generatedAt, candidates: [] };
    }

    const candidates: FinderCandidate[] = [];
    const seen = new Set<string>();
    for (const value of raw.relays) {
      const relay = asRecord(value);
      if (!relay || typeof relay.url !== 'string') continue;
      const url = normalizeRelayUrl(relay.url);
      if (!url || !url.startsWith('wss://') || !isPublicRelayUrl(url) || seen.has(url)) continue;

      const advertisedNips = cleanNips(relay.advertisedNips);
      const sip01Advertised = relay.sip01Advertised === true;
      if (!sip01Advertised && !advertisedNips.includes(50)) continue;

      const evidence = asRecord(relay.evidence);
      const measurements = asRecord(relay.measurements);
      const median = measurements?.medianOpenRttMs;
      seen.add(url);
      candidates.push({
        url,
        advertisedNips,
        sip01Advertised,
        evidence: {
          monitorCount: typeof evidence?.nip66MonitorCount === 'number'
            ? Math.max(0, Math.floor(evidence.nip66MonitorCount))
            : 0,
          lastSeenAt: typeof evidence?.lastSeenAt === 'number' ? evidence.lastSeenAt : 0,
          uptime30dSampleRatio: typeof measurements?.uptime30dSampleRatio === 'number'
            ? Math.min(1, Math.max(0, measurements.uptime30dSampleRatio))
            : 0,
          medianOpenRttMs: typeof median === 'number' && Number.isFinite(median) && median >= 0
            ? median
            : null,
        },
      });
    }

    // Recent sightings and sample-based uptime help choose which candidates
    // to inspect first; these are not trust scores or conformance verdicts.
    candidates.sort((a, b) =>
      b.evidence.lastSeenAt - a.evidence.lastSeenAt ||
      b.evidence.uptime30dSampleRatio - a.evidence.uptime30dSampleRatio ||
      (a.evidence.medianOpenRttMs ?? Number.POSITIVE_INFINITY) -
        (b.evidence.medianOpenRttMs ?? Number.POSITIVE_INFINITY),
    );
    return { status: 'available', generatedAt: raw.generatedAt, candidates };
  } catch {
    return { status: 'unavailable', candidates: [] };
  }
}

async function fetchNip11(httpUrl: string, viaProxy: boolean): Promise<RelayInfoDoc | null> {
  const target = viaProxy ? `${CORS_PROXY}${encodeURIComponent(httpUrl)}` : httpUrl;
  const response = await fetch(target, {
    headers: { Accept: 'application/nostr+json' },
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
  });
  if (!response.ok) return null;
  return asRecord(await response.json()) as RelayInfoDoc | null;
}

/**
 * Fetch a relay's live NIP-11 document, direct first and via the CORS proxy
 * second. Returned NIP flags are explicitly advertisements only.
 */
export async function probeRelay(
  url: string,
  context: CandidateContext = { sources: new Set(['local-list']) },
): Promise<InspectedRelay | null> {
  const httpUrl = url.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://');
  const start = performance.now();

  // The shared CORS proxy is allowed only for a relay explicitly configured
  // by the user or a built-in bootstrap relay. Public feed/NIP-66 candidates
  // are untrusted input and must not be forwarded through a proxy that may
  // have broader network reach than this browser.
  const allowProxy = context.sources.has('local-list') || context.sources.has('built-in');
  for (const viaProxy of (allowProxy ? [false, true] : [false])) {
    try {
      const document = await fetchNip11(httpUrl, viaProxy);
      if (!document) continue;
      const nips = cleanNips(document.supported_nips);
      const uncaged = asRecord(document.uncaged_index);
      const nip50 = nips.includes(50);
      const sip01 = uncaged?.sip01 === true;
      return {
        url,
        nip50,
        sip01,
        latencyMs: Math.round(performance.now() - start),
        via: viaProxy ? 'proxy' : 'direct',
        sources: [...context.sources],
        finderEvidence: context.finderEvidence,
      };
    } catch {
      // Try the CORS proxy before marking the relay unavailable.
    }
  }
  return null;
}

/** Probe the user's currently configured relay list for NIP-11 metadata. */
export async function probeRelayList(
  urls: string[],
  onProgress?: (url: string, result: InspectedRelay | null) => void,
): Promise<Map<string, InspectedRelay>> {
  const out = new Map<string, InspectedRelay>();
  for (let i = 0; i < urls.length; i += PROBE_BATCH) {
    const batch = urls.slice(i, i + PROBE_BATCH);
    const settled = await Promise.all(batch.map((url) => probeRelay(url)));
    for (const [j, value] of settled.entries()) {
      if (value) out.set(value.url, value);
      onProgress?.(batch[j], value);
    }
  }
  return out;
}

/** Query NIP-66 kind:30166 announcements for advertised NIP-50 relays. */
export async function fetchNip66Candidates(extraBootstrap: string[] = []): Promise<string[]> {
  const bootstrap = [...new Set([...NIP66_BOOTSTRAP, ...SEARCH_RELAYS, ...extraBootstrap])];
  const pool = new SimplePool();
  const seen = new Set<string>();
  const candidates: string[] = [];
  try {
    const perRelay = await Promise.allSettled(
      bootstrap.map((url) =>
        Promise.race([
          pool.querySync([url], { kinds: [30166], '#N': ['50'], limit: 200 }),
          new Promise<never[]>((resolve) => setTimeout(() => resolve([]), 6_000)),
        ]),
      ),
    );
    for (const result of perRelay) {
      if (result.status !== 'fulfilled') continue;
      for (const event of result.value) {
        const d = event.tags.find(([name]) => name === 'd')?.[1];
        if (!d) continue;
        const network = event.tags.find(([name]) => name === 'n')?.[1];
        if (network && network !== 'clearnet') continue;
        const url = normalizeRelayUrl(d);
        if (!url || !url.startsWith('wss://') || seen.has(url)) continue;
        seen.add(url);
        candidates.push(url);
      }
    }
  } finally {
    pool.close(bootstrap);
  }
  return candidates;
}

function addSource(
  map: Map<string, CandidateContext>,
  url: string,
  source: DiscoverySource,
  finderEvidence?: FinderRelayEvidence,
): void {
  const existing = map.get(url) ?? { sources: new Set<DiscoverySource>() };
  existing.sources.add(source);
  if (finderEvidence) existing.finderEvidence = finderEvidence;
  map.set(url, existing);
}

/**
 * Full sweep: built-in seeds + the Finder evidence feed + NIP-66, followed by
 * independent live NIP-11 inspection. A listing is never auto-added.
 */
export async function runDiscovery(
  extraBootstrap: string[] = [],
  onProgress?: (done: number, total: number) => void,
): Promise<DiscoveryResult> {
  const [finderFeed, nip66] = await Promise.all([
    fetchRelayFinderCandidates(),
    fetchNip66Candidates(extraBootstrap).catch(() => [] as string[]),
  ]);

  const candidateMap = new Map<string, CandidateContext>();
  for (const rawUrl of SEED_CANDIDATES) {
    const url = normalizeRelayUrl(rawUrl);
    if (url) addSource(candidateMap, url, 'built-in');
  }
  for (const candidate of finderFeed.candidates) {
    addSource(candidateMap, candidate.url, '0xrelay-finder', candidate.evidence);
  }
  for (const url of nip66) addSource(candidateMap, url, 'nip-66');

  const candidates = [...candidateMap.entries()].slice(0, MAX_CANDIDATES);
  const inspected: InspectedRelay[] = [];
  let done = 0;

  for (let i = 0; i < candidates.length; i += PROBE_BATCH) {
    const batch = candidates.slice(i, i + PROBE_BATCH);
    const settled = await Promise.all(batch.map(([url, context]) => probeRelay(url, context)));
    for (const value of settled) {
      if (value && (value.nip50 || value.sip01)) inspected.push(value);
    }
    done += batch.length;
    onProgress?.(done, candidates.length);
  }

  inspected.sort((a, b) => a.latencyMs - b.latencyMs);
  return {
    inspected,
    candidates: candidates.length,
    unavailable: candidates.length - inspected.length,
    relayFinderFeed: {
      status: finderFeed.status,
      generatedAt: finderFeed.generatedAt,
      candidates: finderFeed.candidates.length,
    },
  };
}
