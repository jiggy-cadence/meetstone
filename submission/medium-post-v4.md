# MeetStone: attendance as a count, not a list

*A Tari Ootle template and a browser demo that count attendance without recording names.*

Twelve people walk into a room. Afterward, the group needs to prove twelve people came: for a quorum, a grant report, or just to know the meetup is real. What it doesn't want is a list of those twelve names sitting in public forever.

Sign-in sheets, Discord roles and POAPs all solve attendance by publishing who attended. Most of the time that's fine. For a DAO vote on something sensitive, a support group, or a meetup where being seen carries a cost, the list is the problem.

MeetStone keeps the count and leaves out the list.

## How it works

1. The organizer creates a meeting: a title, a ticket count and a deadline.
2. They mint one-time claim tickets. The chain stores only a hash (a commitment) of each ticket, never the ticket itself.
3. Each attendee claims a ticket and casts an attendance proof with a nullifier, a one-time value that marks the ticket as used.
4. Casting twice with the same ticket is rejected.
5. At close, the public result is a number. The template stores no name, no face and no location.

Try it in 30 seconds, with no wallet or signup: https://jiggy-cadence.github.io/meetstone/
Source (MIT): https://github.com/jiggy-cadence/meetstone

The template is real Rust for Tari Ootle. All eight engine tests pass (run 2026-11-30). They cover the full flow, double attendance, nullifier reuse across tickets, wrong secrets, actions after close, duplicate commitments, and a check that the demo hashes the same way the template does.

## How it differs from QuietTicket

QuietTicket, also in this round, uses the same claim-ticket pattern for silent voting, and it proved the pattern works on Ootle. MeetStone points that pattern at a different question. QuietTicket casts ballots and tallies by choice. MeetStone casts attendance proofs, and its tally is one number: how many showed up. It's about presence, not votes, with a handout designed to happen in person.

## What this MVP doesn't do yet

I'd rather you hear this from me than find it in the repo:

- The in-person handout isn't built. The plan is a magnetic tap at the door. That hardware isn't part of this round, so today a claim link is a string that can be forwarded.
- It isn't anonymous yet. In the template, `claim` takes the ticket secret as a plain argument and logs the ticket index, so a careful observer could link a claim to a cast. Commit-reveal or a holder signature fixes this, and it's first on the list.
- The organizer is trusted. There are no access controls yet, so anyone could call mint or close, or cast for a claimed ticket without its secret. A session-key commitment is stored but never checked. Organizer checks come next.
- It's not deployed. It runs in the engine tests and the demo, not yet on Esmeralda.

The full list is in [`docs/THREAT-MODEL.md`](https://github.com/jiggy-cadence/meetstone/blob/main/docs/THREAT-MODEL.md).

## Why Tari

Counting people without exposing them is a small privacy job, and privacy by default is what Tari is for. Ootle templates let it be one small contract instead of its own chain.

## What's next

1. Commit-reveal for claims, so secrets stay off-chain.
2. Organizer identity and checks on mint, close and cast.
3. Deploy to Esmeralda.
4. The tap ceremony on real hardware.
5. Tooling so any club can run a meeting without writing code.

If you run a group that should be able to prove it met without publishing who came, I'd love to hear what you'd need. 〰️

*Built for the Tari November Build Contest.*
