import { SectionHeader } from '@/components/pd';

const VAULT_URL = 'https://open-knowledge-vault-sip-01.vercel.app';
const VAULT_REPO = 'https://github.com/SIP-01/Open-Knowledge-Vault';

export function VaultSection() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <SectionHeader index="07" eyebrow="preservation layer" title="Open Knowledge Vault"
        right={<div className="font-mono-pd text-[10px] uppercase tracking-[0.2em] text-[#7c87a0]">independent catalogue · Blossom · Nsite</div>} />
      <p className="-mt-2 mb-8 max-w-3xl text-[13.5px] leading-relaxed text-[#9aa3b8]">
        The ecosystem's rights-aware preservation workspace. It complements the SIP-01 search fabric by managing catalogue
        metadata, rights evidence, verified file replicas and signed static-site snapshots. This dashboard currently provides
        an ecosystem entry point and architecture reference; it does not yet ingest Vault publication events or report live Blossom replica health.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <article className="panel p-5"><div className="font-mono-pd text-[9px] uppercase tracking-[0.2em] text-[#f0b45a]">01 / Catalogue</div><h2 className="mt-2 font-display text-2xl text-[#ede6d6]">Discover & curate</h2><p className="mt-3 text-[12.5px] leading-relaxed text-[#9aa3b8]">Public bibliographic metadata is searchable and source-attributed. Metadata import does not imply a right to copy the underlying work.</p></article>
        <article className="panel p-5"><div className="font-mono-pd text-[9px] uppercase tracking-[0.2em] text-[#f0b45a]">02 / Rights gate</div><h2 className="mt-2 font-display text-2xl text-[#ede6d6]">Rights before bytes</h2><p className="mt-3 text-[12.5px] leading-relaxed text-[#9aa3b8]">Unknown or unclear rights remain metadata-only. File upload and replication require a supported rights basis and an explicit attestation for the exact file.</p></article>
        <article className="panel p-5"><div className="font-mono-pd text-[9px] uppercase tracking-[0.2em] text-[#f0b45a]">03 / Storage</div><h2 className="mt-2 font-display text-2xl text-[#ede6d6]">Verified Blossom replicas</h2><p className="mt-3 text-[12.5px] leading-relaxed text-[#9aa3b8]">Content-addressed objects are fetched back and SHA-256 checked before a replica is counted. Long-term retention still requires independent audits and restore tests.</p></article>
        <article className="panel p-5"><div className="font-mono-pd text-[9px] uppercase tracking-[0.2em] text-[#f0b45a]">04 / Publication</div><h2 className="mt-2 font-display text-2xl text-[#ede6d6]">Nostr-signed Nsite</h2><p className="mt-3 text-[12.5px] leading-relaxed text-[#9aa3b8]">A NIP-07 or NIP-55 signer approves the NIP-5A manifest (kind 35128) and immutable snapshot (kind 5128). Secret keys never enter this dashboard.</p></article>
      </div>
      <div className="panel mt-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="font-display text-xl text-[#ede6d6]">Open the preservation workspace</h2><p className="mt-1 text-[12px] leading-relaxed text-[#9aa3b8]">This is a separate browser-local application with its own signer, relay and storage configuration.</p></div>
        <div className="flex flex-wrap gap-3 font-mono-pd text-[10px] uppercase tracking-[0.16em]">
          <a href={VAULT_URL} target="_blank" rel="noreferrer" className="border border-[#f0b45a]/60 bg-[#f0b45a]/10 px-4 py-3 text-[#f0b45a] transition hover:bg-[#f0b45a]/20">Open Vault ↗</a>
          <a href={VAULT_REPO} target="_blank" rel="noreferrer" className="border border-[#1a2540] px-4 py-3 text-[#7c87a0] transition hover:border-[#f0b45a] hover:text-[#f0b45a]">Source ↗</a>
        </div>
      </div>
      <div className="mt-6 border border-[#f0b45a]/20 bg-[#f0b45a]/5 p-4">
        <div className="font-mono-pd text-[9px] uppercase tracking-[0.2em] text-[#f0b45a]">Wire-format separation</div>
        <p className="mt-2 text-[12px] leading-relaxed text-[#9aa3b8]">SIP-01 kind 39697 stays a web-observation event. ORBSTR kind 39698 remains a separate capability profile. Vault NIP-5A events and Blossom objects are their own publication and storage layer; do not treat them as 39697 observations or infer that a signed event proves file rights, safety or retention.</p>
      </div>
    </section>
  );
}
