//! In-process Ootle engine tests for MeetStone (`tari_template_test_tooling`).
//! Flow: create → mint → claim → cast → double-reject → close → tally.
//! Presence, not votes: the only published number is attendance count.

use sha2::{Digest, Sha256};
use tari_ootle_transaction::args;
use tari_template_lib_types::{ComponentAddress, Hash32};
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

fn ticket_commit(meeting: &Hash32, secret: &[u8]) -> Hash32 {
    sha256(&[b"ms:ticket:", meeting.as_ref(), secret])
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

#[test]
fn create_mint_claim_cast_tally() {
    let (mut test, component, mid) = setup();

    let secrets: [&[u8]; 3] = [b"ticket-secret-0", b"ticket-secret-1", b"ticket-secret-2"];
    let commits: Vec<Hash32> = secrets.iter().map(|s| ticket_commit(&mid, s)).collect();

    let _: () = test.call_method(component, "mint_tickets", args![commits], vec![]);
    assert_eq!(
        test.call_method::<u32>(component, "ticket_count", args![], vec![]),
        3
    );

    // Two of three ticket holders show up.
    let _: () = test.call_method(component, "claim", args![0u32, secrets[0].to_vec()], vec![]);
    assert!(test.call_method::<bool>(component, "is_claimed", args![0u32], vec![]));
    let nf0 = nullifier(&mid, b"nf-seed-0");
    let _: () = test.call_method(component, "cast", args![0u32, nf0, present_proof()], vec![]);

    let _: () = test.call_method(component, "claim", args![1u32, secrets[1].to_vec()], vec![]);
    let nf1 = nullifier(&mid, b"nf-seed-1");
    let _: () = test.call_method(component, "cast", args![1u32, nf1, present_proof()], vec![]);

    // Third ticket never claimed — the no-show.
    assert!(!test.call_method::<bool>(component, "is_attended", args![2u32], vec![]));

    let _: () = test.call_method(component, "close", args![], vec![]);
    let count: u32 = test.call_method(component, "reveal_and_tally", args![], vec![]);
    assert_eq!(count, 2);
    assert_eq!(
        test.call_method::<u32>(component, "attendance_count", args![], vec![]),
        2
    );
    assert!(test.call_method::<bool>(component, "is_tallied", args![], vec![]));
}

#[test]
fn double_attendance_same_ticket_rejected() {
    let (mut test, component, mid) = setup();
    let secret = b"ticket-secret-dup";
    let commits = vec![ticket_commit(&mid, secret)];
    let _: () = test.call_method(component, "mint_tickets", args![commits], vec![]);
    let _: () = test.call_method(component, "claim", args![0u32, secret.to_vec()], vec![]);

    let nf = nullifier(&mid, b"same-nf");
    let _: () = test.call_method(component, "cast", args![0u32, nf, present_proof()], vec![]);

    let reason = test.execute_expect_failure(
        test.transaction()
            .call_method(component, "cast", args![0u32, nf, present_proof()])
            .build_and_seal(test.secret_key()),
        vec![],
    );
    assert_reject_reason(reason, "ticket already attended");
}

#[test]
fn same_nullifier_second_ticket_rejected() {
    let (mut test, component, mid) = setup();
    let secrets: [&[u8]; 2] = [b"ticket-secret-a", b"ticket-secret-b"];
    let commits: Vec<Hash32> = secrets.iter().map(|s| ticket_commit(&mid, s)).collect();
    let _: () = test.call_method(component, "mint_tickets", args![commits], vec![]);
    let _: () = test.call_method(component, "claim", args![0u32, secrets[0].to_vec()], vec![]);
    let _: () = test.call_method(component, "claim", args![1u32, secrets[1].to_vec()], vec![]);

    // One nullifier spent by ticket 0; ticket 1 reusing it is a double attendance.
    let nf = nullifier(&mid, b"shared-nf");
    let _: () = test.call_method(component, "cast", args![0u32, nf, present_proof()], vec![]);

    let reason = test.execute_expect_failure(
        test.transaction()
            .call_method(component, "cast", args![1u32, nf, present_proof()])
            .build_and_seal(test.secret_key()),
        vec![],
    );
    assert_reject_reason(reason, "nullifier already spent (double attendance)");
}

#[test]
fn bad_ticket_secret_rejected() {
    let (mut test, component, mid) = setup();
    let commits = vec![ticket_commit(&mid, b"real-secret")];
    let _: () = test.call_method(component, "mint_tickets", args![commits], vec![]);

    let reason = test.execute_expect_failure(
        test.transaction()
            .call_method(component, "claim", args![0u32, b"wrong-secret".to_vec()])
            .build_and_seal(test.secret_key()),
        vec![],
    );
    assert_reject_reason(reason, "ticket secret does not match commitment");
}

#[test]
fn claim_after_close_rejected() {
    let (mut test, component, mid) = setup();
    let secret = b"ticket-secret-late";
    let commits = vec![ticket_commit(&mid, secret)];
    let _: () = test.call_method(component, "mint_tickets", args![commits], vec![]);
    let _: () = test.call_method(component, "close", args![], vec![]);

    let reason = test.execute_expect_failure(
        test.transaction()
            .call_method(component, "claim", args![0u32, secret.to_vec()])
            .build_and_seal(test.secret_key()),
        vec![],
    );
    assert_reject_reason(reason, "meeting closed");
}

#[test]
fn cast_after_close_rejected() {
    let (mut test, component, mid) = setup();
    let secret = b"ticket-secret-late-cast";
    let commits = vec![ticket_commit(&mid, secret)];
    let _: () = test.call_method(component, "mint_tickets", args![commits], vec![]);
    let _: () = test.call_method(component, "claim", args![0u32, secret.to_vec()], vec![]);
    let _: () = test.call_method(component, "close", args![], vec![]);

    let nf = nullifier(&mid, b"nf-late");
    let reason = test.execute_expect_failure(
        test.transaction()
            .call_method(component, "cast", args![0u32, nf, present_proof()])
            .build_and_seal(test.secret_key()),
        vec![],
    );
    assert_reject_reason(reason, "meeting closed");
}

#[test]
fn duplicate_ticket_commitments_rejected() {
    let (mut test, component, mid) = setup();
    let dup = ticket_commit(&mid, b"same-secret");

    let reason = test.execute_expect_failure(
        test.transaction()
            .call_method(component, "mint_tickets", args![vec![dup, dup]])
            .build_and_seal(test.secret_key()),
        vec![],
    );
    assert_reject_reason(reason, "duplicate ticket commitment");
}

#[test]
fn domain_tags_match_sim_prefix() {
    assert_eq!(meetstone::domain::TAG_TICKET, b"ms:ticket:");
    assert_eq!(meetstone::domain::TAG_NULLIFIER, b"ms:nullifier:");
    assert_eq!(meetstone::domain::TAG_SESSION, b"ms:session:");
}
