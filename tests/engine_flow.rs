//! In-process Ootle engine tests for MeetStone (`tari_template_test_tooling`).
//! Flow: create → mint → claim → cast → double-reject → close → tally.
//! Presence, not votes: the only published number is attendance count.

use sha2::{Digest, Sha256};
use ootle_byte_type::ToByteType;
use tari_crypto::ristretto::RistrettoSecretKey;
use tari_ootle_common_types::{
    TemplateSignatureBinding, crypto::create_key_pair_from_seed, sign_template_message_schnorr,
};
use tari_ootle_transaction::{Network, args};
use tari_template_lib_types::{
    ComponentAddress, Hash32,
    crypto::{PublicKey, SchnorrSignatureBytes},
};
use tari_template_test_tooling::{
    TemplateTest,
    support::assert_error::assert_reject_reason,
};

fn sha256(parts: &[&[u8]]) -> Hash32 {
    let mut h = Sha256::new();
    for p in parts {
        h.update(p);
    }
    let out = h.finalize();
    Hash32::from(<[u8; 32]>::try_from(out.as_slice()).expect("32"))
}

fn meeting_id() -> Hash32 {
    sha256(&[b"meetstone-test-meeting"])
}

const DOMAIN: &[u8] = b"MeetStone.ticket.v1";

/// A ticket: the holder's keypair. Only the public key ever reaches the chain.
struct Ticket {
    sk: RistrettoSecretKey,
    pk: PublicKey,
}

fn ticket(seed: u8) -> Ticket {
    let (sk, pk) = create_key_pair_from_seed(seed);
    Ticket { sk, pk: PublicKey::from(pk.to_byte_type()) }
}

/// Commitment minted on-chain: SHA256("ms:ticket:" || meeting_id || ticket_public_key).
fn ticket_commit(meeting: &Hash32, t: &Ticket) -> Hash32 {
    sha256(&[b"ms:ticket:", meeting.as_ref(), t.pk.as_bytes()])
}

fn sign(t: &Ticket, component: ComponentAddress, msg: Hash32) -> SchnorrSignatureBytes {
    let binding = TemplateSignatureBinding::component(Network::LocalNet, component);
    sign_template_message_schnorr(&t.sk, &binding, DOMAIN, msg.as_ref())
}

fn claim_sig(t: &Ticket, c: ComponentAddress, mid: &Hash32, index: u32) -> SchnorrSignatureBytes {
    sign(t, c, sha256(&[b"ms:claim:", mid.as_ref(), &index.to_le_bytes()]))
}

fn cast_sig(
    t: &Ticket, c: ComponentAddress, mid: &Hash32, index: u32, nf: &Hash32, proof: &[u8],
) -> SchnorrSignatureBytes {
    sign(t, c, sha256(&[b"ms:cast:", mid.as_ref(), &index.to_le_bytes(), nf.as_ref(), proof]))
}

fn nullifier(meeting: &Hash32, seed: &[u8]) -> Hash32 {
    sha256(&[b"ms:nullifier:", meeting.as_ref(), seed])
}

fn session_commit(meeting: &Hash32, key: &[u8]) -> Hash32 {
    sha256(&[b"ms:session:", meeting.as_ref(), key])
}

fn setup() -> (TemplateTest, ComponentAddress, Hash32) {
    let mut test = TemplateTest::my_crate();
    let mid = meeting_id();
    let session = session_commit(&mid, b"demo-session-key");
    let component: ComponentAddress = test.call_function(
        "MeetStone",
        "create",
        args![
            mid,
            "TAP night — proof you were there".to_string(),
            session,
            5u32,
            0u64
        ],
        vec![],
    );
    (test, component, mid)
}

/// A sealed attendance proof: byte0 == 1 means "present".
fn present_proof() -> Vec<u8> {
    vec![1u8]
}

/// Mint tickets for `seeds` and return their keypairs.
fn mint(test: &mut TemplateTest, c: ComponentAddress, mid: &Hash32, seeds: &[u8]) -> Vec<Ticket> {
    let tickets: Vec<Ticket> = seeds.iter().map(|s| ticket(*s)).collect();
    let commits: Vec<Hash32> = tickets.iter().map(|t| ticket_commit(mid, t)).collect();
    let _: () = test.call_method(c, "mint_tickets", args![commits], vec![]);
    tickets
}

fn claim(test: &mut TemplateTest, c: ComponentAddress, mid: &Hash32, t: &Ticket, i: u32) {
    let sig = claim_sig(t, c, mid, i);
    let _: () = test.call_method(c, "claim", args![i, t.pk.clone(), sig], vec![]);
}

fn cast(test: &mut TemplateTest, c: ComponentAddress, mid: &Hash32, t: &Ticket, i: u32, nf: Hash32) {
    let sig = cast_sig(t, c, mid, i, &nf, &present_proof());
    let _: () = test.call_method(c, "cast", args![i, nf, present_proof(), sig], vec![]);
}

fn expect_fail(test: &mut TemplateTest, c: ComponentAddress, method: &str, a: Vec<tari_ootle_transaction::builder::named_args::NamedArg>, reason: &str) {
    let r = test.execute_expect_failure(
        test.transaction().call_method(c, method, a).build_and_seal(test.secret_key()),
        vec![],
    );
    assert_reject_reason(r, reason);
}

#[test]
fn create_mint_claim_cast_tally() {
    let (mut test, component, mid) = setup();
    let ts = mint(&mut test, component, &mid, &[10, 11, 12]);
    assert_eq!(test.call_method::<u32>(component, "ticket_count", args![], vec![]), 3);

    // Two of three ticket holders show up.
    claim(&mut test, component, &mid, &ts[0], 0);
    assert!(test.call_method::<bool>(component, "is_claimed", args![0u32], vec![]));
    cast(&mut test, component, &mid, &ts[0], 0, nullifier(&mid, b"nf-seed-0"));
    claim(&mut test, component, &mid, &ts[1], 1);
    cast(&mut test, component, &mid, &ts[1], 1, nullifier(&mid, b"nf-seed-1"));

    // Third ticket never claimed — the no-show.
    assert!(!test.call_method::<bool>(component, "is_attended", args![2u32], vec![]));

    let _: () = test.call_method(component, "close", args![], vec![]);
    let count: u32 = test.call_method(component, "reveal_and_tally", args![], vec![]);
    assert_eq!(count, 2);
    assert_eq!(test.call_method::<u32>(component, "attendance_count", args![], vec![]), 2);
    assert!(test.call_method::<bool>(component, "is_tallied", args![], vec![]));
}

/// The claim transaction carries a public key and a signature; the private key bytes appear
/// nowhere in its serialized form. Searches the raw borsh bytes of the sealed transaction
/// (a Debug string would not even show the public key, so it cannot detect a leak). A positive
/// control first proves the search can see an argument that IS in the transaction.
#[test]
fn claim_carries_no_secret_in_args() {
    let (mut test, component, mid) = setup();
    let ts = mint(&mut test, component, &mid, &[20]);
    let sig = claim_sig(&ts[0], component, &mid, 0);
    let tx = test
        .transaction()
        .call_method(component, "claim", args![0u32, ts[0].pk.clone(), sig])
        .build_and_seal(test.secret_key());
    let wire = borsh::to_vec(&tx).expect("transaction serializes");
    let contains = |needle: &[u8]| wire.windows(needle.len()).any(|w| w == needle);
    assert!(contains(ts[0].pk.as_bytes()), "control: public key must be visible in serialized tx");
    let sk_bytes = tari_crypto::tari_utilities::ByteArray::as_bytes(&ts[0].sk).to_vec();
    assert_eq!(sk_bytes.len(), 32);
    assert!(!contains(&sk_bytes), "ticket private key leaked into transaction");
    let _: () = test.call_method(component, "claim", args![0u32, ts[0].pk.clone(), claim_sig(&ts[0], component, &mid, 0)], vec![]);
    assert!(test.call_method::<bool>(component, "is_claimed", args![0u32], vec![]));
}

/// Two components for the same meeting_id: a claim signature made for A must not verify on B
/// (the engine binds signatures to the current component), while a fresh signature for B does.
#[test]
fn cross_component_claim_replay_rejected() {
    let (mut test, a, mid) = setup();
    let b: ComponentAddress = test.call_function(
        "MeetStone",
        "create",
        args![mid, "second component, same meeting".to_string(), session_commit(&mid, b"demo-session-key"), 5u32, 0u64],
        vec![],
    );
    assert_ne!(a, b);
    let ts = mint(&mut test, a, &mid, &[80]);
    let _ = mint(&mut test, b, &mid, &[80]);
    let sig_for_a = claim_sig(&ts[0], a, &mid, 0);
    expect_fail(&mut test, b, "claim", args![0u32, ts[0].pk.clone(), sig_for_a.clone()], "bad claim signature");
    assert!(!test.call_method::<bool>(b, "is_claimed", args![0u32], vec![]));
    // The signature is still good where it was made.
    let _: () = test.call_method(a, "claim", args![0u32, ts[0].pk.clone(), sig_for_a], vec![]);
    // A fresh signature bound to B verifies on B.
    let _: () = test.call_method(b, "claim", args![0u32, ts[0].pk.clone(), claim_sig(&ts[0], b, &mid, 0)], vec![]);
    assert!(test.call_method::<bool>(b, "is_claimed", args![0u32], vec![]));
}

#[test]
fn double_attendance_same_ticket_rejected() {
    let (mut test, component, mid) = setup();
    let ts = mint(&mut test, component, &mid, &[30]);
    claim(&mut test, component, &mid, &ts[0], 0);
    let nf = nullifier(&mid, b"same-nf");
    cast(&mut test, component, &mid, &ts[0], 0, nf);
    let sig = cast_sig(&ts[0], component, &mid, 0, &nf, &present_proof());
    expect_fail(&mut test, component, "cast", args![0u32, nf, present_proof(), sig], "ticket already attended");
}

#[test]
fn same_nullifier_second_ticket_rejected() {
    let (mut test, component, mid) = setup();
    let ts = mint(&mut test, component, &mid, &[40, 41]);
    claim(&mut test, component, &mid, &ts[0], 0);
    claim(&mut test, component, &mid, &ts[1], 1);
    let nf = nullifier(&mid, b"shared-nf");
    cast(&mut test, component, &mid, &ts[0], 0, nf);
    let sig = cast_sig(&ts[1], component, &mid, 1, &nf, &present_proof());
    expect_fail(&mut test, component, "cast", args![1u32, nf, present_proof(), sig],
        "nullifier already spent (double attendance)");
}

/// A key that does not hash to the minted commitment is rejected.
#[test]
fn wrong_ticket_key_rejected() {
    let (mut test, component, mid) = setup();
    let _ = mint(&mut test, component, &mid, &[50]);
    let imposter = ticket(99);
    let sig = claim_sig(&imposter, component, &mid, 0);
    expect_fail(&mut test, component, "claim", args![0u32, imposter.pk.clone(), sig],
        "ticket key does not match commitment");
}

/// Right public key, signature from the wrong private key (a key-holder impersonation).
#[test]
fn wrong_reveal_signature_rejected() {
    let (mut test, component, mid) = setup();
    let ts = mint(&mut test, component, &mid, &[60, 61]);
    let other = ticket(62);
    let sig = claim_sig(&other, component, &mid, 0);
    expect_fail(&mut test, component, "claim", args![0u32, ts[0].pk.clone(), sig], "bad claim signature");
    // A genuine signature for a different index is not a valid reveal for this one either.
    let sig_idx1 = claim_sig(&ts[0], component, &mid, 1);
    expect_fail(&mut test, component, "claim", args![0u32, ts[0].pk.clone(), sig_idx1], "bad claim signature");
}

/// Replaying a captured, valid reveal (claim or cast) is rejected.
#[test]
fn reveal_replay_rejected() {
    let (mut test, component, mid) = setup();
    let ts = mint(&mut test, component, &mid, &[70]);
    let csig = claim_sig(&ts[0], component, &mid, 0);
    let _: () = test.call_method(component, "claim", args![0u32, ts[0].pk.clone(), csig.clone()], vec![]);
    expect_fail(&mut test, component, "claim", args![0u32, ts[0].pk.clone(), csig], "ticket already claimed");

    let nf = nullifier(&mid, b"nf-replay");
    let ksig = cast_sig(&ts[0], component, &mid, 0, &nf, &present_proof());
    let _: () = test.call_method(component, "cast", args![0u32, nf, present_proof(), ksig.clone()], vec![]);
    expect_fail(&mut test, component, "cast", args![0u32, nf, present_proof(), ksig], "ticket already attended");
}

/// Cast without the ticket key (a stranger who watched the claim) is rejected.
#[test]
fn cast_without_ticket_key_rejected() {
    let (mut test, component, mid) = setup();
    let ts = mint(&mut test, component, &mid, &[80]);
    claim(&mut test, component, &mid, &ts[0], 0);
    let nf = nullifier(&mid, b"nf-stranger");
    let stranger = ticket(81);
    let sig = cast_sig(&stranger, component, &mid, 0, &nf, &present_proof());
    expect_fail(&mut test, component, "cast", args![0u32, nf, present_proof(), sig], "bad cast signature");
}

#[test]
fn claim_after_close_rejected() {
    let (mut test, component, mid) = setup();
    let ts = mint(&mut test, component, &mid, &[90]);
    let _: () = test.call_method(component, "close", args![], vec![]);
    let sig = claim_sig(&ts[0], component, &mid, 0);
    expect_fail(&mut test, component, "claim", args![0u32, ts[0].pk.clone(), sig], "meeting closed");
}

#[test]
fn cast_after_close_rejected() {
    let (mut test, component, mid) = setup();
    let ts = mint(&mut test, component, &mid, &[100]);
    claim(&mut test, component, &mid, &ts[0], 0);
    let _: () = test.call_method(component, "close", args![], vec![]);
    let nf = nullifier(&mid, b"nf-late");
    let sig = cast_sig(&ts[0], component, &mid, 0, &nf, &present_proof());
    expect_fail(&mut test, component, "cast", args![0u32, nf, present_proof(), sig], "meeting closed");
}

#[test]
fn duplicate_ticket_commitments_rejected() {
    let (mut test, component, mid) = setup();
    let dup = ticket_commit(&mid, &ticket(110));
    expect_fail(&mut test, component, "mint_tickets", args![vec![dup, dup]], "duplicate ticket commitment");
}

#[test]
fn domain_tags_match_sim_prefix() {
    assert_eq!(meetstone::domain::TAG_TICKET, b"ms:ticket:");
    assert_eq!(meetstone::domain::TAG_NULLIFIER, b"ms:nullifier:");
    assert_eq!(meetstone::domain::TAG_SESSION, b"ms:session:");
    assert_eq!(meetstone::domain::TAG_CLAIM, b"ms:claim:");
    assert_eq!(meetstone::domain::TAG_CAST, b"ms:cast:");
}
