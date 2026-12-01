//! MeetStone — Ootle template for claim-ticket proof-of-meeting.
//!
//! Presence, not votes. An organizer creates a meeting and mints one-time
//! claim tickets. The ticket is distributed by a physical ceremony — a
//! magnetic tap — off-chain: you only hold a claim link if you were
//! actually there. The holder claims the ticket, casts an attendance proof
//! with a nullifier, and after close the meeting publishes the attendance
//! count. The count is public from the first cast — only the holder's
//! identity is sealed. The template's public getters return counts only;
//! observers do not see commitment or nullifier values. (Claims reveal the ticket
//! public key and a signature, never a secret — see docs/COMMIT-REVEAL.md for
//! the design and the residual leaks.)
//!
//! Delta vs QuietTicket (silent voting): no options, no ballots, no tally
//! by choice. The only published number is how many tickets were cast.
//! The session-key commitment is stored but never verified by the template —
//! it binds the meeting to one tap ceremony only by convention, not by check.
//!
//! Primary judge path remains the walletless browser sim in `site/`. This
//! template is the on-chain shape exercised by `tests/engine_flow.rs` when
//! the toolchain works.

pub mod domain;

use tari_template_lib::prelude::*;

custom_signature_domain!(MeetStoneDomain, b"MeetStone.ticket.v1");

#[template]
mod meet_stone {
    use super::*;

    /// On-chain meeting: ticket commitments, nullifiers, sealed proofs, count.
    pub struct MeetStone {
        meeting_id: Hash32,
        title: String,
        /// Commitment to the tap ceremony's fresh session key for this meeting.
        session_key_commit: Hash32,
        ticket_cap: u32,
        deadline_epoch: u64,
        /// One commitment per minted claim ticket (holder secret stays off-chain).
        ticket_commitments: Vec<Hash32>,
        claimed: Vec<bool>,
        /// Ticket public key revealed at claim (the private key is never on-chain).
        ticket_keys: Vec<Option<PublicKey>>,
        attended: Vec<bool>,
        nullifiers: Vec<Hash32>,
        /// Opaque sealed attendance proofs; MVP: byte0 == 1 means "present".
        sealed_proofs: Vec<Vec<u8>>,
        closed: bool,
        attendance_count: u32,
        tallied: bool,
    }

    impl MeetStone {
        /// Open a meeting. `deadline_epoch` uses `Consensus::current_epoch()` (0 in TemplateTest default).
        pub fn create(
            meeting_id: Hash32,
            title: String,
            session_key_commit: Hash32,
            ticket_cap: u32,
            deadline_epoch: u64,
        ) -> Component<Self> {
            assert!(!title.is_empty(), "title required");
            assert!(ticket_cap >= 1 && ticket_cap <= 64, "ticket_cap 1–64");

            Component::new(Self {
                meeting_id,
                title,
                session_key_commit,
                ticket_cap,
                deadline_epoch,
                ticket_commitments: Vec::new(),
                claimed: Vec::new(),
                ticket_keys: Vec::new(),
                attended: Vec::new(),
                nullifiers: Vec::new(),
                sealed_proofs: Vec::new(),
                closed: false,
                attendance_count: 0,
                tallied: false,
            })
            .with_access_rules(AccessRules::allow_all())
            .create()
        }

        /// Mint N ticket commitments (organizer). Secrets / claim links stay off-chain.
        /// In the real flow these links are handed out by the tap ceremony, in person.
        pub fn mint_tickets(&mut self, commitments: Vec<Hash32>) {
            assert!(!self.closed, "meeting closed");
            assert!(
                self.ticket_commitments.is_empty(),
                "tickets already minted"
            );
            assert!(
                !commitments.is_empty() && (commitments.len() as u32) <= self.ticket_cap,
                "commitment count must be 1..=ticket_cap"
            );
            // One secret must not redeem two indices: a duplicated
            // commitment would let a single claim link cast twice.
            for (i, c) in commitments.iter().enumerate() {
                for other in &commitments[i + 1..] {
                    assert!(c != other, "duplicate ticket commitment");
                }
            }
            let n = commitments.len();
            self.ticket_commitments = commitments;
            self.claimed = vec![false; n];
            self.ticket_keys = vec![None; n];
            self.attended = vec![false; n];
            emit_event("mint_tickets", metadata![
                "count" => n.to_string(),
            ]);
        }

        /// Claim ticket `index`. The holder reveals the ticket *public* key (its hash must match the
        /// minted commitment) and a Schnorr signature over `claim_message(meeting, index)`. The
        /// ticket private key never leaves the holder's device.
        pub fn claim(&mut self, index: u32, ticket_pubkey: PublicKey, signature: SchnorrSignatureBytes) {
            assert!(!self.closed, "meeting closed");
            let i = index as usize;
            assert!(i < self.ticket_commitments.len(), "bad ticket index");
            assert!(!self.claimed[i], "ticket already claimed");

            // Domain tag must match `domain::TAG_TICKET` / site/sim.js
            let got = intrinsics::hash_sha256_parts(&[b"ms:ticket:", self.meeting_id.as_ref(), ticket_pubkey.as_bytes()]);
            assert!(
                got == self.ticket_commitments[i],
                "ticket key does not match commitment"
            );
            let msg = intrinsics::hash_sha256_parts(&[b"ms:claim:", self.meeting_id.as_ref(), &index.to_le_bytes()]);
            let sig = Signature::<MeetStoneDomain>::new(signature);
            assert!(
                sig.verify_for_component(&ticket_pubkey, msg.as_ref()),
                "bad claim signature"
            );
            self.claimed[i] = true;
            self.ticket_keys[i] = Some(ticket_pubkey);
            emit_event("claim", metadata![]);
        }

        /// Cast a sealed attendance proof for a claimed ticket. The cast must be signed by the key
        /// revealed at claim, over `cast_message(meeting, index, nullifier, proof)`, so knowing the
        /// public claim data is not enough to cast for someone else.
        /// Nullifier must be unique (double-attendance reject).
        pub fn cast(&mut self, index: u32, nullifier: Hash32, sealed_proof: Vec<u8>, signature: SchnorrSignatureBytes) {
            assert!(!self.closed, "meeting closed");
            let i = index as usize;
            assert!(i < self.ticket_commitments.len(), "bad ticket index");
            assert!(self.claimed[i], "claim ticket before casting");
            assert!(!self.attended[i], "ticket already attended");
            assert!(!sealed_proof.is_empty(), "empty proof");
            assert!(sealed_proof[0] == 1, "proof must attest presence");

            let key = self.ticket_keys[i].clone().expect("claimed ticket has key");
            let msg = intrinsics::hash_sha256_parts(&[
                b"ms:cast:",
                self.meeting_id.as_ref(),
                &index.to_le_bytes(),
                nullifier.as_ref(),
                sealed_proof.as_slice(),
            ]);
            let sig = Signature::<MeetStoneDomain>::new(signature);
            assert!(sig.verify_for_component(&key, msg.as_ref()), "bad cast signature");

            for n in &self.nullifiers {
                assert!(*n != nullifier, "nullifier already spent (double attendance)");
            }

            self.nullifiers.push(nullifier);
            self.sealed_proofs.push(sealed_proof);
            self.attended[i] = true;
            emit_event("cast", metadata![]);
        }

        /// Close after deadline. `deadline_epoch` is compared against
        /// `Consensus::current_epoch()` here (0 in TemplateTest default).
        pub fn close(&mut self) {
            assert!(!self.closed, "already closed");
            let now = Consensus::current_epoch();
            assert!(now >= self.deadline_epoch, "deadline not reached");
            self.closed = true;
            emit_event("close", metadata![
                "proofs" => self.sealed_proofs.len().to_string(),
            ]);
        }

        /// Reveal sealed proofs and publish the attendance count.
        /// Every proof attests presence, so the count is the number of proofs.
        pub fn reveal_and_tally(&mut self) -> u32 {
            assert!(self.closed, "close before tally");
            assert!(!self.tallied, "already tallied");

            let mut count = 0u32;
            for proof in &self.sealed_proofs {
                assert!(proof[0] == 1, "proof must attest presence");
                count += 1;
            }
            self.attendance_count = count;
            self.tallied = true;
            emit_event("tally", metadata![
                "attendance" => count.to_string(),
            ]);
            count
        }

        pub fn title(&self) -> String {
            self.title.clone()
        }

        pub fn ticket_count(&self) -> u32 {
            self.ticket_commitments.len() as u32
        }

        pub fn is_closed(&self) -> bool {
            self.closed
        }

        pub fn is_tallied(&self) -> bool {
            self.tallied
        }

        pub fn attendance_count(&self) -> u32 {
            self.attendance_count
        }

        pub fn proof_count(&self) -> u32 {
            self.sealed_proofs.len() as u32
        }

        pub fn nullifier_count(&self) -> u32 {
            self.nullifiers.len() as u32
        }

        pub fn is_claimed(&self, index: u32) -> bool {
            self.claimed.get(index as usize).copied().unwrap_or(false)
        }

        pub fn is_attended(&self, index: u32) -> bool {
            self.attended.get(index as usize).copied().unwrap_or(false)
        }
    }
}
