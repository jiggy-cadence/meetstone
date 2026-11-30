# MeetStone ◉

**Claim-ticket proof-of-meeting / presence attestation for Tari Ootle.**

Built for the Tari **November Build Contest** (forum `t/520`, theme: MVP).

**Play the walletless simulation:** https://jiggy-cadence.github.io/meetstone/
(or open `site/index.html` locally — no wallet, no faucet, no signup)

MeetStone is a **presence** primitive, not a vote and not an escrow. An organizer
creates a meeting and mints one-time **claim tickets**. The ticket is distributed
by a physical ceremony — a magnetic tap — off-chain: you only hold a claim link
if you were actually there. The holder claims a ticket — in the sim this is
shown as a presence credential with a zero-balance path, but that is sim display
only: the template issues no credential object and has no fee, vault, or sponsor
logic — casts an **attendance proof** with a nullifier so double-attendance
fails, then the meeting closes and publishes the attendance count. The count is
public from the first cast; only holder identity is sealed. The template's
public getters return counts, not commitment or nullifier values.

**Why it matters:** DAOs, clubs, and event organizers need to prove people
showed up without doxxing them. Existing Ootle entries cover escrow and voting;
nobody has done presence. And the ticket's distribution — in person, by tap —
is the one thing a remote attacker cannot fake, in the intended design. In this
MVP the ceremony is future work and the claim link is a copyable bearer string;
see the threat model.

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
| Session key | Fresh secret per meeting. In the MVP the sim generates it in-browser; the tap ceremony deriving it is future work. The chain sees only its commitment — and nothing in the template verifies it (stored, never checked). |
| Presence credential | Sim display only: the template issues no credential object, and there is no fee, vault, or sponsor logic. A sponsor-pool / ticket self-pay fee path is a planned integration, not implemented. |
| Attendance proof | Proof bytes with byte 0 == 1 ("present") + nullifier. Second cast with same nullifier fails. The presence flag is public from the moment of cast. |
| Close / tally | After deadline (enforced by the template; the sim's deadline label is display-only): publish the attendance count. The count is public from the first cast — there is nothing sealed left to open. "Verifiable" in this MVP means the count equals the number of cast proofs anyone can read from the template; it is not a cryptographic verification of distinct humans. |
| Sim demo | Full flow offline in the browser. |
| Ootle template | Rust `tari_template_lib` wasm (`src/lib.rs`) + `tests/engine_flow.rs` via `tari_template_test_tooling`. |

```
organizer ──mint──▶  N claim tickets (links / QR, handed out by tap)
                         │
            meetstone:… │  (shared in person: tap, never posted)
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
| Session-key commitment | Stored on the component, not exposed by any getter — see threat model |
| Ticket holder identity | ❌ Hidden — and neither holder identity nor ticket commitments are exposed by getters; the template returns counts only |
| Meeting location | ❌ Never recorded |
| Attendance before reveal | Public — every cast publishes a proof, so the count is readable from the first cast; only holder identity is sealed |
| Nullifier (spent ticket) | Count only — the template returns `nullifier_count()`, not nullifier values; a nullifier proves one-attendance per ticket only if the caller derives it from the secret (the template does not enforce the derivation) |
| Final attendance count | Yes — and readable from the first cast (`proof_count`), not only after close/reveal |

See [`docs/THREAT-MODEL.md`](docs/THREAT-MODEL.md).

## Known sim limitations

The browser demo is a faithful flow model, not the chain. Where it differs
from the template, it differs openly:

- **Deadline label is display-only.** The template enforces `deadline_epoch`
  at close; the sim has no epoch clock and closes immediately.
- **Sim claim bypasses the secret check.** The template's `claim` verifies
  the ticket secret against the commitment; the sim looks the ticket up by id
  (the page already holds the secret) and never performs the hash check.
- **Fee path / credential are sim display only.** No fee, vault, sponsor, or
  credential logic exists in the template.
- **Nullifier derivation is client-side.** The sim derives the nullifier from
  the secret; the template accepts any unique nullifier and checks only
  uniqueness.
- **Sealed proof is a demo seal.** The sim XOR-masks a "present" marker with
  the session key; the template only checks `proof[0] == 1`. The presence
  flag is public in both.

## Status

- Walletless browser simulation (create → mint → claim → cast → reject double → close/tally)
- README delta lines, MIT, threat-model sketch, Pages workflow
- Rust Ootle `#[template]` (`src/lib.rs`) + domain tags + engine tests (`tests/engine_flow.rs`)
- Release template WASM measured **204,332 bytes (~200 KiB)** — plain `cargo build --release --target wasm32-unknown-unknown`, sha256 `2508c66b…` (the 143,232 figure recorded earlier did not reproduce: the pre-fix code rebuilds to 204,051 bytes under the same command, so the old number is withdrawn).
- Sapient / Esmeralda live path (optional bonus — not deployed)
- The real tap ceremony (magnetic hardware + phone magnetometer) is a **future step** — the stone hardware is not in hand for this round, and no ceremony run is claimed here.

### Rust / engine

```
rustup show   # expects 1.97.1 + wasm32-unknown-unknown
cargo test    # TemplateTest compiles template wasm; see docs/TOOLCHAIN.md
```

## License

MIT — see [`LICENSE`](LICENSE).
