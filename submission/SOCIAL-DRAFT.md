# MeetStone announcement draft (Bluesky / Reddit / Medium)

Post ONE of these (one post per submission).

## Short (Bluesky)

MeetStone ◉ — proof-of-meeting on Tari Ootle.

Mint claim tickets. Holders claim one and cast an attendance proof, once each,
and the chain publishes a count. The template stores no names or locations. The
in-person magnetic tap that would hand out tickets is future work.

Demo (no wallet): https://jiggy-cadence.github.io/meetstone/
Code (MIT): https://github.com/jiggy-cadence/meetstone

Tari November Build Contest, MVP round. Presence, not votes.

## Longer (Reddit / Medium)

**MeetStone: proof-of-meeting on Tari Ootle, attendance as a count, not a list**

DAOs and clubs need attendance proof. Today that means a sign-in sheet, a
Discord role, or a POAP — all of which link your identity to a place and time,
forever, on a public ledger.

MeetStone is a different primitive, built on Tari Ootle: the organizer mints
one-time claim tickets and, in the intended design, hands them out with a
physical tap, in person. That ceremony is not built yet; today a claim link is a
copyable string. A holder claims a ticket and casts an attendance proof with a
nullifier (so double attendance fails), and after close the meeting publishes
one number: how many showed up.

What the template stores: that count. It stores no name, face or location.
It has limits: the claim link is a copyable string today, and the template
takes the ticket secret as a plain argument. See docs/THREAT-MODEL.md.

Try it with no wallet: https://jiggy-cadence.github.io/meetstone/
Source (MIT): https://github.com/jiggy-cadence/meetstone

Built for the Tari November Build Contest (MVP round). The demo is a
walletless simulation; the template is a real Rust Ootle template with
in-process engine tests. The live tap ceremony is the next step.
