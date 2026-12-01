# MeetStone threat model (MVP sketch)

## What the chain guarantees

- **One attendance per ticket.** In the sim, the nullifier is
  `SHA256("ms:nullifier:" || meeting_id || nullifier_seed)`, with the seed
  derived from the ticket secret at claim time. A second cast with the same
  nullifier is rejected on-chain, and reusing one nullifier across two
  tickets is also rejected — the nullifier set is global to the meeting.
  Caveat: the template accepts *any* unique 32-byte nullifier and checks
  only uniqueness — the derivation lives client-side in the sim, not on-chain.
  Duplicate ticket commitments are rejected at mint, so one secret cannot
  redeem two indices, but the chain cannot prove two casts came from two
  distinct humans.
- **Ticket secrecy (sim only).** In the sim, only the commitment
  `SHA256("ms:ticket:" || meeting_id || secret)` is displayed on-chain.
  In the template, `claim` takes the ticket secret as a plaintext call
  argument and both `claim` and `cast` emit the ticket index — so an observer
  can link a commitment index to a nullifier. Without the secret, the
  commitment is unlinkable to a holder; with the claim transaction visible,
  the link is public. Severity depends on Ootle's transaction-visibility
  model, which we have not verified — see limits below.
- **No location, no identity.** The template stores no location, no names, no pubkeys.
  The title is public by design (organizers name their meetings); everything else
  about *who* and *where* stays off-chain.

## What it does NOT guarantee (honest limits)

- **No organizer / permissionless component.** The template is created with
  `AccessRules::allow_all()` and stores no organizer identity, so anyone can
  mint first (locking out the real organizer — mint is one-shot), close early
  once the deadline passes, or cast for a claimed ticket without holding its
  secret. For this MVP the organizer is a trusted host and the component is
  assumed to be created and driven by them; a production version needs an
  organizer badge and caller checks on mint/close/cast.
- **Claim/cast linkability (commit-reveal on branch cadence/commit-reveal).** The branch
  replaces the plaintext secret with a ticket public key plus a Schnorr signature
  (domain `MeetStone.ticket.v1`, bound to the component by the engine); see
  docs/COMMIT-REVEAL.md. The private key never appears in any transaction. Remaining
  residuals: claim and cast are still linkable via the revealed public key and index; the
  index is public in the call arguments; the public key is public after claim; a claim
  front-run is effect-identical (the claim marks the same ticket attended); the organizer
  holds all ticket keys. Cross-component replay is rejected (test
  `cross_component_claim_replay_rejected`). On main, `claim` still takes the secret as a
  plaintext call argument and emits the ticket index, and `cast` emits the index too — an
  observer can join commitment index → secret → nullifier from public chain data alone.
  Severity of the remaining linkability depends on Ootle's transaction-visibility model,
  which we have not verified.
- **Session-key commitment is stored, never verified.** Nothing reads
  `session_key_commit` — not `cast`, not `reveal_and_tally`. The tally does
  not check proofs against it, so the commitment currently binds nothing.
- **The attendance count is public from the first cast.** Every valid proof
  attests presence (`proof[0] == 1`), and `proof_count()` / `nullifier_count()`
  are readable before close. Nothing is "sealed" before reveal in the template;
  only holder identity is sealed. The sim's sealed proof is a demo XOR mask,
  not encryption.
- **No length cap on sealed_proof.** Only byte 0 is inspected, so a cast can
  store an arbitrarily large proof (state-bloat note; engine-level caps, if
  any, are untested).
- **Ticket sharing.** A holder can hand their claim link to someone else before
  claiming. The chain cannot tell who tapped. This is the same bound every
  claim-link system has — the mitigation is the ceremony itself: links are handed
  out in person, at the meeting, minutes before the deadline, so there is little
  time or reason to forward them. A future version can bind the ticket to the
  ceremony's session key more tightly (per-tap HMAC), but that is not in this MVP.
- **Organizer trust.** The organizer mints the tickets and holds the session key
  until close. A malicious organizer can mint extra tickets, or refuse to close.
  The tally is verifiable *given* the organizer's inputs — it is not a
  trustless setup. For this MVP the organizer is the event host, and the
  attendance count is a claim the host publishes, checkable by anyone who held
  a ticket.
- **The sim is not a proof.** The browser demo uses Web Crypto SHA-256 and an
  XOR "seal" for the constant "present" value. It demonstrates the *flow*,
  not the cryptography. Production sealing belongs in the template + a real
  reveal protocol, not in a demo page.
- **No live network.** The template is not published to Esmeralda or mainnet
  in this round. Engine tests run in-process via `tari_template_test_tooling`;
  they prove the state machine, not a deployment.
