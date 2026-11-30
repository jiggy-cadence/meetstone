<!-- DRAFT reply for Tari forum t/520 November Build Contest.
     DO NOT POST until the author fills in the payment address + announcement link.
     Prefer ≤5 outbound links if the account is still low trust. -->

## MeetStone ◉ — claim-ticket proof-of-meeting on Tari Ootle

**Code (MIT):** https://github.com/jiggy-cadence/meetstone  
**Play demo (no wallet):** https://jiggy-cadence.github.io/meetstone/  
**Tari payment address:** 128oGJiBBQDnui1LsJdUhkPEa2j9guLErMzFwh3WWEg3ErqQvGbyA8Wyf6ZVR5gH17qgJUJdPXUzrfc7ozWwykc4xbS  
**Announcement:** _(Bluesky / Reddit / Medium link — posted by the author; no X)_

**What it is**  
MeetStone is a proof-of-meeting MVP: organizers mint one-time **claim tickets**, members claim a ticket (shown in the sim as a presence credential with a zero-balance path — sim display only; the template issues no credential and has no fee logic), cast an **attendance proof** with a nullifier so double-attendance fails, then close and publish the attendance count. The count is public from the first cast; only holder identity is sealed. The template's getters return counts, not commitment or nullifier values.

The ticket is distributed by a physical ceremony — a magnetic tap — off-chain: you only hold a claim link if you were actually there. That is the one thing a remote attacker cannot fake, in the intended design. In this MVP the ceremony is future work and the claim link is a copyable bearer string; see the threat model.

**Why it is not a reskin**
- vs **QuietTicket** (silent voting, same round): ballots → **attendance proofs**; tally-by-choice → **one number: how many showed up**. Presence, not votes.
- vs **escrow entries** (RentVault, OotleGig): no money moves. The scarce thing is *being there*.
- vs **Ootle Pass / Ootle Forge**: no memberships, no game — a privacy primitive for proving attendance without doxxing members.

**What's included**
- Walletless browser simulation on GitHub Pages (create → mint → claim → cast → reject double attendance → close / tally)
- Rust Ootle `#[template]` + in-process engine tests (`tari_template_test_tooling`, 8/8 green)
- Threat-model sketch and README deltas called out on the homepage
- MIT license

**Honesty notes**  
The default judge path is the **simulation** — no faucet, Sapient, or testnet fee required. The template is not published to Esmeralda/mainnet in this round, and the real tap ceremony (magnetic hardware) is a future step — no ceremony run is claimed here. Sim limitations (deadline label display-only; sim claim bypasses the secret check; fee/credential display-only) are documented in the README. A live Esmeralda / Sapient path is optional bonus evidence and is not claimed in this post unless/until we publish explorer links.

Feedback welcome — especially from DAO/event organizers who need attendance proof without collecting names.
