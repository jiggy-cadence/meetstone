# MeetStone threat model (MVP sketch)

## What the chain guarantees

- **One attendance per ticket.** The nullifier is `SHA256("ms:nullifier:" || meeting_id || nullifier_seed)`.
  The seed is derived from the ticket secret at claim time and never leaves the holder.
  A second cast with the same nullifier is rejected on-chain. Reusing one nullifier
  across two tickets is also rejected — the nullifier set is global to the meeting.
- **Ticket secrecy.** Only the commitment `SHA256("ms:ticket:" || meeting_id || secret)`
  is ever on-chain. The secret travels off-chain, in person, via the tap ceremony.
  Without the secret, the commitment is unlinkable to a holder.
- **No location, no identity.** The template stores no location, no names, no pubkeys.
  The title is public by design (organizers name their meetings); everything else
  about *who* and *where* stays off-chain.

## What it does NOT guarantee (honest limits)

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
