# MeetStone announcement draft (Bluesky / Reddit / Medium)

Post ONE of these (one post per submission). Fill in the demo link once Pages is live.

## Short (Bluesky)

MeetStone ◉ — proof-of-meeting on Tari Ootle.

Mint claim tickets. Hand them out with a magnetic tap, in person. Holders prove
they showed up — once, under seal — and the chain publishes a count. No names.
No location. No doxxing your own members to prove they came.

Demo (no wallet): https://jiggy-cadence.github.io/meetstone/
Code (MIT): https://github.com/jiggy-cadence/meetstone

Tari November Build Contest, MVP round. Presence, not votes.

## Longer (Reddit / Medium)

**MeetStone: prove you were there without saying who you are**

DAOs and clubs need attendance proof. Today that means a sign-in sheet, a
Discord role, or a POAP — all of which link your identity to a place and time,
forever, on a public ledger.

MeetStone is a different primitive, built on Tari Ootle: the organizer mints
one-time claim tickets and hands them out with a physical tap — a magnetic
ceremony, in person. You only hold a claim link if you were actually there.
You claim a presence credential, cast a sealed attendance proof with a
nullifier (so double-attendance fails), and after close the meeting publishes
one verifiable number: how many distinct people showed up.

What the chain sees: a session-key commitment, ticket commitments, nullifiers.
What it never sees: a name, a face, a location.

Try it with no wallet: https://jiggy-cadence.github.io/meetstone/
Source (MIT): https://github.com/jiggy-cadence/meetstone

Built for the Tari November Build Contest (MVP round). The demo is a
walletless simulation; the template is a real Rust Ootle template with
in-process engine tests. The live tap ceremony is the next step.
