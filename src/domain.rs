//! Domain-separated tags for MeetStone commitments / nullifiers.
//! Browser sim (`site/sim.js`) and this template must stay aligned.
//!
//! These are **not** QuietTicket tags — presence attestation, not voting.
//! The ticket secret is what the physical tap ceremony hands out: you only
//! hold a claim link if you were actually there. The chain never learns
//! who held which ticket or where the meeting happened.

/// Ticket commitment: `SHA256("ms:ticket:" || meeting_id || ticket_public_key)`
pub const TAG_TICKET: &[u8] = b"ms:ticket:";

/// Nullifier: `SHA256("ms:nullifier:" || meeting_id || nullifier_seed)`
pub const TAG_NULLIFIER: &[u8] = b"ms:nullifier:";

/// Session-key commitment: `SHA256("ms:session:" || meeting_id || session_key)`
/// The session key is the tap ceremony's fresh secret for this meeting.
/// Tickets are derived from it off-chain; the chain only ever sees this commitment.
pub const TAG_SESSION: &[u8] = b"ms:session:";

/// Claim message (signed by the ticket key): `SHA256("ms:claim:" || meeting_id || index_le_u32)`
pub const TAG_CLAIM: &[u8] = b"ms:claim:";

/// Cast message (signed by the ticket key):
/// `SHA256("ms:cast:" || meeting_id || index_le_u32 || nullifier || sealed_proof)`
pub const TAG_CAST: &[u8] = b"ms:cast:";
