# Forum follow-up draft (not posted — for Jiggy to review)

Follow-up on MeetStone: the claim no longer takes the ticket secret.

In the first post I listed one known hole: `claim` took the ticket secret as a plain call
argument, and `claim` and `cast` both emitted the ticket index. A hash commit-reveal does not fix
that, because the reveal still publishes the preimage. So I changed what a ticket is.

A ticket is now a Ristretto keypair. Mint stores `SHA256("ms:ticket:" || meeting_id || public_key)`.
`claim` takes the public key and a Schnorr signature (domain-separated, scoped to the component by
the engine's `verify_for_component`), and `cast` needs a signature from the same key. The private
key never appears in a transaction, replaying a claim or cast is rejected, and someone who watched
the claim can't cast for the holder. 12 engine tests pass in-process.

What it does not fix: claim and cast are still linkable, since both carry the index and the revealed
key verifies the cast signature. Hiding that needs a ring or zero-knowledge proof. The browser sim
uses a hash stand-in for the key and doesn't verify signatures. Nothing is deployed.

Write-up and PR (agent-written, unmerged): https://github.com/jiggy-cadence/meetstone/pull/3. Does Ootle expose a cheaper way to hide the
index than a ZK proof? I haven't found one.
