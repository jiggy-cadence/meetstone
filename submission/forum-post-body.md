<!-- DRAFT reply for Tari forum t/520 November Build Contest.
     DO NOT POST until the author fills in the payment address + announcement link.
     Prefer ≤5 outbound links if the account is still low trust. -->

## MeetStone ◉ — claim-ticket proof-of-meeting on Tari Ootle

**Code (MIT):** https://github.com/jiggy-cadence/meetstone  
**Play demo (no wallet):** https://jiggy-cadence.github.io/meetstone/  
**Tari payment address:** _(fill in before posting — L1 XTM receive address)_  
**Announcement:** _(Bluesky / Reddit / Medium link — posted by the author; no X)_

**What it is**  
MeetStone is a proof-of-meeting MVP: organizers mint one-time **claim tickets**, members claim a presence credential (zero-balance path), cast a **sealed attendance proof** with a nullifier so double-attendance fails, then close and publish a verifiable attendance count. Chain observers see commitments and nullifiers — not who attended or where the meeting happened.

The ticket is distributed by a physical ceremony — a magnetic tap — off-chain: you only hold a claim link if you were actually there. That is the one thing a remote attacker cannot fake.

**Why it is not a reskin**
- vs **QuietTicket** (silent voting, same round): ballots → **sealed attendance proofs**; tally-by-choice → **one number: how many showed up**. Presence, not votes.
- vs **escrow entries** (RentVault, OotleGig): no money moves. The scarce thing is *being there*.
- vs **Ootle Pass / Ootle Forge**: no memberships, no game — a privacy primitive for proving attendance without doxxing members.

**What's included**
- Walletless browser simulation on GitHub Pages (create → mint → claim → cast → reject double attendance → close / tally)
- Rust Ootle `#[template]` + in-process engine tests (`tari_template_test_tooling`, 7/7 green)
- Threat-model sketch and README deltas called out on the homepage
- MIT license

**Honesty notes**  
The default judge path is the **simulation** — no faucet, Sapient, or testnet fee required. The template is not published to Esmeralda/mainnet in this round, and the real tap ceremony (magnetic hardware) is a future step — no ceremony run is claimed here. A live Esmeralda / Sapient path is optional bonus evidence and is not claimed in this post unless/until we publish explorer links.

Feedback welcome — especially from DAO/event organizers who need attendance proof without collecting names.
