# MeetStone ◉

**Claim-ticket proof-of-meeting / presence attestation for Tari Ootle.**

Built for the Tari **November Build Contest** (forum `t/520`, theme: MVP).

**Play the walletless simulation:** https://jiggy-cadence.github.io/meetstone/
(or open `site/index.html` locally — no wallet, no faucet, no signup)

MeetStone is a **presence** primitive, not a vote and not an escrow. An organizer
creates a meeting and mints one-time **claim tickets**. The ticket is distributed
by a physical ceremony — a magnetic tap — off-chain: you only hold a claim link
if you were actually there. The holder claims a presence credential with a
zero-balance path, casts a **sealed attendance proof** with a nullifier so
double-attendance fails, then the meeting closes and publishes a verifiable
attendance count. Chain observers see commitments and nullifiers — never who
attended or where the meeting happened.

**Why it matters:** DAOs, clubs, and event organizers need to prove people
showed up without doxxing them. Existing Ootle entries cover escrow and voting;
nobody has done presence. And the ticket's distribution — in person, by tap —
is the one thing a remote attacker cannot fake.

## Demo path (judges — ~3 minutes)

1. Open the Pages demo → **Play demo (no wallet)**.
2. Create a meeting → mint N claim tickets → claim as an attendee → cast sealed attendance.
3. Try to attend again with the same ticket → **rejected** (nullifier spent).
4. Close / reveal / tally → public attendance count; "What the chain sees" panel stays honest.
5. Optional later: live on Esmeralda via Sapient (`window.tari`) — bonus, not required for this MVP path.

## How to run locally

```
git clone https://github.com/jiggy-cadence/meetstone.git
cd meetstone
# any static server, or just open the file:
python3 -m http.server 8080 --directory site
# then visit http://127.0.0.1:8080/
```

The simulation engine lives in `site/sim.js` (browser-only: SHA-256 commitments,
nullifiers, sealed proofs). No Node, no Rust toolchain required for the demo path.

## Architecture (MVP)

| Layer | Role |
| --- | --- |
| Claim tickets | One-time secret links (QR / DM). On-chain: commitment only — no holder identity. In the real flow the tap ceremony hands them out in person. |
| Session key | Fresh secret per meeting, derived by the tap ceremony. Chain sees only its commitment. |
| Presence credential | Issued on claim; fee path designed for sponsor pool or ticket self-pay. |
| Sealed cast | Attendance proof (constant "present") + nullifier. Second cast with same nullifier fails. |
| Close / tally | After deadline: open sealed proofs, publish verifiable attendance count. |
| Sim demo | Full flow offline in the browser. |
| Ootle template | Rust `tari_template_lib` wasm (`src/lib.rs`) + `tests/engine_flow.rs` via `tari_template_test_tooling`. |

```
organizer ──mint──▶  N claim tickets (links / QR, handed out by tap)
                         │
            ticket:ms…   │  (shared in person: tap, never posted)
                         ▼
              claim  →  presence credential (zero-balance path)
                         │
                         ▼
              cast   →  sealed proof + nullifier   (double-cast rejected)
                         │
              close  →  reveal / tally (public count)
```

## What the chain sees (sketch)

| Field | Visible? |
| --- | --- |
| Meeting title / ticket cap / deadline | Yes |
| Session-key commitment | Yes — the key itself stays off-chain |
| Ticket holder identity | ❌ Hidden — only ticket commitment |
| Meeting location | ❌ Never recorded |
| Attendance before reveal | ❌ Sealed |
| Nullifier (spent ticket) | Yes — proves one-attendance without linking to holder without the ticket secret |
| Final attendance count | Yes — after close/reveal |

See [`docs/THREAT-MODEL.md`](docs/THREAT-MODEL.md).

## Status

- Walletless browser simulation (create → mint → claim → cast → reject double → close/tally)
- README delta lines, MIT, threat-model sketch, Pages workflow
- Rust Ootle `#[template]` (`src/lib.rs`) + domain tags + engine tests (`tests/engine_flow.rs`)
- Release template WASM measured **143,232 bytes (~140 KiB)** — smaller than QuietTicket's 149,834 bytes; small WASM is a feature, not an accident.
- Sapient / Esmeralda live path (optional bonus — not deployed)
- The real tap ceremony (magnetic hardware + phone magnetometer) is a **future step** — the stone hardware is not in hand for this round, and no ceremony run is claimed here.

### Rust / engine

```
rustup show   # expects 1.97.1 + wasm32-unknown-unknown
cargo test    # TemplateTest compiles template wasm; see docs/TOOLCHAIN.md
```

## License

MIT — see [`LICENSE`](LICENSE).
