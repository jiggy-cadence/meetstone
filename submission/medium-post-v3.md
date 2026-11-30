# MeetStone: proof-of-meeting on Tari Ootle, attendance as a count, not a list

*A small Tari Ootle template and a browser demo for counting who showed up without keeping a list of who they were.*

## The problem

Most ways of proving you attended something publish who attended. A sign-in sheet is a list of names with a place and a time. A Discord role ties an identity to a server. A POAP is a public record that one wallet was at one event.

Often that is fine. Sometimes it is the whole problem: a DAO voting on something sensitive, a support group, a meetup somewhere that being seen matters. Those groups still need to say "twelve people were in the room" without handing out the twelve names.

## What MeetStone does

MeetStone is a Tari Ootle template plus a walletless browser demo. The flow has six steps:

1. Create a meeting with a title, a ticket count and a deadline.
2. Mint one-time claim tickets. The chain stores a commitment (a hash) for each ticket, not the ticket secret.
3. Claim a ticket. The holder shows they know the ticket's secret.
4. Cast an attendance proof with a nullifier, a unique value that marks that ticket as used.
5. Try a double attendance. A second cast with a spent nullifier is rejected.
6. Close and tally. In the demo, one of five tickets was used, so the count is 1.

The public result is a number. The template stores no name, no face and no location.

Demo: https://jiggy-cadence.github.io/meetstone/
Source (MIT): https://github.com/jiggy-cadence/meetstone

## What's real, and what isn't

I would rather you hear the limits from me than find them in the repo.

Real:
- The template is real Rust for Ootle. I ran them on 2026-11-30 and all eight in-process engine tests pass. They cover mint, claim, cast and tally on the happy path, double attendance on the same ticket, reuse of one nullifier across two tickets, a wrong ticket secret, claim and cast after close, duplicate commitments, and a check that the sim and template hash with the same domain prefixes.
- The demo is a simulation. It uses no wallet, no testnet and no signup. It builds commitments the way the template does. A review round before this post found mismatches between the sim and the template, and I fixed them.
- The attendance count is public from the first cast. Only holder identity is meant to stay hidden.

Not real, or not yet:
- The in-person ceremony is not built. The idea is that tickets are handed out face to face with a magnetic tap, so only people in the room hold a claim link. The magnetic hardware is not built for this round and no ceremony has been run. Today a claim link is a plain string that can be copied and forwarded.
- The secret is not kept off-chain in the template. The demo only shows the commitment. In the template, `claim` takes the ticket secret as a plain argument, and `claim` and `cast` both emit the ticket index. Someone watching could link index, secret and nullifier. How visible that is depends on Ootle's transaction visibility, which I have not verified. "Anonymous" would be too strong a word for this version.
- Anyone can call the template. It is created with allow-all access and stores no organizer identity. Anyone can mint first and lock out the real organizer, close early once the deadline has passed, or cast for a claimed ticket without its secret. For this MVP the organizer is a trusted host.
- Some stored data does nothing yet. The session-key commitment is stored and never checked. Nullifier uniqueness is enforced, but the derivation lives in the client, so the chain cannot show that two casts came from two different people.
- The tally is a claim by the host. It can be checked by someone who held a ticket, given the organizer's inputs. It is not a trustless count.
- Not deployed. The template is not on Esmeralda or mainnet. The tests prove the state machine, not a deployment.

The full list is in `docs/THREAT-MODEL.md`.

## Why Tari

Presence attestation is a small, private-by-default job, and Tari's pitch is privacy as a default. Ootle is its programmable layer, so a template fits there. In the contest thread I saw escrow and voting entries and did not see a proof-of-presence entry. I may have missed one.

## What's next

In order: fix the secret-on-claim problem with commit-reveal or a holder signature, add organizer checks to mint, close and cast, deploy to Esmeralda, and build the tap ceremony with real hardware. After that, organizer tooling so a club can run a meeting without writing code.

Built for the Tari November Build Contest (MVP round).
