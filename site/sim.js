/**
 * MeetStone walletless simulation engine.
 * Browser-only: SHA-256 commitments, ticket secrets, sealed attendance proofs, nullifiers.
 * Pedagogically faithful to the intended Ootle flow — not a chain proof.
 * SIMULATION: nothing here touches a Tari node, a wallet, or a live ceremony.
 * The tap ceremony (magnetic tap handing out claim links in person) is the
 * future step — this demo stands in for it with on-screen claim links.
 */
(function (global) {
  "use strict";

  const enc = new TextEncoder();

  async function sha256Bytes(data) {
    const buf = typeof data === "string" ? enc.encode(data) : data;
    const dig = await crypto.subtle.digest("SHA-256", buf);
    return new Uint8Array(dig);
  }

  function hex(bytes) {
    return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  // Concatenate raw byte parts — no separators. This is the layout the
  // template uses (src/domain.rs): SHA256(tag || meeting_id || secret/seed/key).
  function concatBytes(...parts) {
    const total = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  function randomBytes(n) {
    const a = new Uint8Array(n);
    crypto.getRandomValues(a);
    return a;
  }

  function b64url(bytes) {
    let s = btoa(String.fromCharCode(...bytes));
    return s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function short(hex, n = 10) {
    return hex.slice(0, n) + "…" + hex.slice(-4);
  }

  /** Sealed attendance proof, template-compatible shape.
   *  Raw bytes whose first byte is 1 ("present") — exactly what
   *  src/lib.rs cast() requires (proof[0] == 1). The remaining bytes
   *  XOR-mask the marker "present" with the session key, so tally can
   *  verify the proof was sealed under this meeting's key. The presence
   *  flag itself is public from the moment of cast — nothing here hides
   *  the count, only the holder's identity. */
  function sealPresence(sessionKeyBytes) {
    const marker = enc.encode("present");
    const out = new Uint8Array(1 + marker.length);
    out[0] = 1;
    for (let i = 0; i < marker.length; i++) {
      out[1 + i] = marker[i] ^ sessionKeyBytes[i % sessionKeyBytes.length];
    }
    return out;
  }

  function unsealPresence(sealedBytes, sessionKeyBytes) {
    if (!sealedBytes || sealedBytes.length < 2 || sealedBytes[0] !== 1) return false;
    const marker = enc.encode("present");
    if (sealedBytes.length - 1 !== marker.length) return false;
    for (let i = 0; i < marker.length; i++) {
      if ((sealedBytes[1 + i] ^ sessionKeyBytes[i % sessionKeyBytes.length]) !== marker[i]) {
        return false;
      }
    }
    return true;
  }

  function newEngine() {
    return {
      phase: "idle", // idle | open | closed | tallied
      meeting: null,
      tickets: [], // { id, secret, commitment, status: minted|claimed|attended, claimLink }
      credentials: {}, // ticketId -> { credentialId, nullifierSeed }
      nullifiers: new Set(),
      proofs: [], // { nullifier, sealed, ticketId }
      attendance: null,
      log: [],
      chainView: [],
    };
  }

  function log(state, msg, kind = "info") {
    state.log.push({ t: Date.now(), msg, kind });
  }

  function pushChain(state, entry) {
    state.chainView.push({ t: Date.now(), ...entry });
  }

  async function createMeeting(state, { title, ticketCount, deadlineLabel }) {
    if (state.phase !== "idle" && state.phase !== "tallied") {
      throw new Error("Finish or reset the current meeting first.");
    }
    if (!title || !String(title).trim()) {
      throw new Error("Give the meeting a title.");
    }
    // Ticket count is validated explicitly — no silent defaults or clamps.
    // 0 / non-numeric falls back to the 5-ticket default and says so;
    // above the 64 cap clamps to 64 and says so.
    const rawCount = Number(ticketCount);
    let n;
    let countNote = null;
    if (!Number.isFinite(rawCount) || rawCount <= 0) {
      n = 5;
      countNote = `Ticket count "${ticketCount}" is not a positive number — using the default of 5.`;
    } else if (rawCount > 64) {
      n = 64;
      countNote = `Ticket count ${Math.trunc(rawCount)} exceeds the 64 cap — using 64.`;
    } else {
      n = Math.trunc(rawCount);
    }
    // The session key is the tap ceremony's fresh secret for this meeting.
    // In the sim it is generated here; in the real flow the stone + phone
    // derive it during the magnetic tap, in person.
    // meetingId is derived ONCE (raw 32 bytes) and reused for every
    // preimage below — the session commitment, ticket commitments, and
    // nullifiers all hash the same meeting_id bytes the template expects.
    const ts = Date.now();
    const meetingIdBytes = await sha256Bytes(enc.encode("meeting:" + title + ":" + ts));
    const meetingId = hex(meetingIdBytes);
    const sessionKeyBytes = randomBytes(32);
    const sessionKeyCommit = hex(
      await sha256Bytes(concatBytes(enc.encode("ms:session:"), meetingIdBytes, sessionKeyBytes))
    );

    state.meeting = {
      meetingId,
      meetingIdBytes,
      title: String(title).trim(),
      ticketCount: n,
      deadlineLabel: deadlineLabel || "demo-epoch+1",
      sessionKey: sessionKeyBytes,
      sessionKeyCommit,
      createdAt: ts,
    };
    state.tickets = [];
    state.credentials = {};
    state.nullifiers = new Set();
    state.proofs = [];
    state.attendance = null;
    state.phase = "open";
    state.chainView = [];
    state.log = [];

    log(state, `Meeting ${meetingId} created · cap ${n} tickets · session key committed`, "ok");
    if (countNote) log(state, countNote, "info");
    pushChain(state, {
      event: "meeting_created",
      visible: {
        meetingId,
        title: state.meeting.title,
        ticketCap: n,
        sessionKeyCommit: short(sessionKeyCommit, 12),
        deadline: state.meeting.deadlineLabel,
      },
      hidden: ["holder identities", "meeting location", "ticket secrets", "session key"],
    });
    return state.meeting;
  }

  async function mintTickets(state) {
    if (!state.meeting || state.phase !== "open") throw new Error("No open meeting.");
    if (state.tickets.length) throw new Error("Tickets already minted for this meeting.");

    const n = state.meeting.ticketCount;
    for (let i = 0; i < n; i++) {
      const secretBytes = randomBytes(24);
      const secret = b64url(secretBytes);
      // Template parity: SHA256("ms:ticket:" || meeting_id || ticket_public_key), raw bytes,
      // no separators (src/domain.rs). The template's key is a Ristretto public key and claim
      // verifies a Schnorr signature; Web Crypto cannot do that, so the sim's "public key" is
      // SHA256("ms:tkpub:" || secret) — a stand-in with the same hash layout, no signature maths.
      const pubKeyBytes = await sha256Bytes(concatBytes(enc.encode("ms:tkpub:"), secretBytes));
      const commitment = hex(
        await sha256Bytes(concatBytes(enc.encode("ms:ticket:"), state.meeting.meetingIdBytes, pubKeyBytes))
      );
      const id = `t${i}`;
      // In the real flow this link is handed out by the tap ceremony, in person —
      // never posted publicly. The sim shows it so judges can play both sides.
      const claimLink = `meetstone:${state.meeting.meetingId}:${secret}`;
      state.tickets.push({
        id,
        index: i,
        secret,
        secretBytes,
        pubKeyBytes,
        commitment,
        status: "minted",
        claimLink,
      });
      pushChain(state, {
        event: "ticket_minted",
        visible: { ticketIndex: i, commitment: short(commitment, 12) },
        hidden: ["claim secret / link", "holder"],
      });
    }
    log(state, `Minted ${n} claim tickets (commitments on “chain”, secrets off-chain)`, "ok");
    return state.tickets;
  }

  async function claimTicket(state, ticketId) {
    if (state.phase !== "open") throw new Error("Meeting is not open.");
    const ticket = state.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new Error("Unknown ticket.");
    if (ticket.status !== "minted") throw new Error(`Ticket ${ticketId} already ${ticket.status}.`);

    // The nullifier seed is derived from the ticket secret (raw bytes).
    // The nullifier itself is SHA256("ms:nullifier:" || meeting_id || seed),
    // byte-identical with the template's test-vector construction — the
    // template takes the nullifier as a precomputed Hash32 and checks only
    // uniqueness, so the derivation lives client-side in the sim.
    const nullifierSeedBytes = await sha256Bytes(
      concatBytes(enc.encode("ms:nfseed:"), state.meeting.meetingIdBytes, ticket.secretBytes)
    );
    // Sim-local credential id, derived from the seed. Display only: the
    // template issues no credential object (see README / threat model).
    const credentialId = hex(nullifierSeedBytes).slice(0, 20);
    // Claim reveals the ticket public key + a signature stand-in, never the secret. The sim
    // checks the commitment the way the template does (hash of the revealed key).
    const revealed = hex(await sha256Bytes(concatBytes(enc.encode("ms:ticket:"), state.meeting.meetingIdBytes, ticket.pubKeyBytes)));
    if (revealed !== ticket.commitment) throw new Error("REJECTED: ticket key does not match commitment.");
    ticket.status = "claimed";
    state.credentials[ticket.id] = {
      credentialId,
      nullifierSeed: nullifierSeedBytes,
      claimedAt: Date.now(),
    };

    log(state, `Claimed ${ticketId} → presence credential ${credentialId.slice(0, 8)}… (sim display — no credential object on-chain)`, "ok");
    pushChain(state, {
      event: "ticket_claimed",
      visible: {
        ticketCommitment: short(ticket.commitment, 12),
        credentialCommitment: short(credentialId, 10),
        // Sim display only: the template has no fee, vault, or sponsor logic.
        feePath: "sim display only — no fee logic in template",
      },
      hidden: ["who claimed", "nullifier seed", "ticket private key"],
    });
    return state.credentials[ticket.id];
  }

  async function castAttendance(state, ticketId) {
    if (state.phase !== "open") throw new Error("Meeting is not open for attendance.");
    const ticket = state.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new Error("Unknown ticket.");
    if (ticket.status === "minted") throw new Error("Claim the ticket before casting attendance.");
    if (ticket.status === "attended") throw new Error("Already attended with this ticket.");

    const cred = state.credentials[ticketId];
    if (!cred) throw new Error("No credential — claim first.");

    // Byte-identical with the template's test-vector construction:
    // SHA256("ms:nullifier:" || meeting_id || seed), raw bytes.
    const nullifier = hex(
      await sha256Bytes(concatBytes(enc.encode("ms:nullifier:"), state.meeting.meetingIdBytes, cred.nullifierSeed))
    );
    if (state.nullifiers.has(nullifier)) {
      const err = new Error("REJECTED: nullifier already spent (double attendance).");
      err.code = "DOUBLE_ATTENDANCE";
      log(state, err.message, "bad");
      pushChain(state, {
        event: "cast_rejected",
        visible: { nullifier: short(nullifier, 12), reason: "nullifier_spent" },
        hidden: ["holder"],
      });
      throw err;
    }

    const sealed = sealPresence(state.meeting.sessionKey);
    state.nullifiers.add(nullifier);
    ticket.status = "attended";
    state.proofs.push({ nullifier, sealed, ticketId, castAt: Date.now() });

    log(state, `Sealed attendance cast from ${ticketId} · nullifier ${short(nullifier, 10)}`, "ok");
    pushChain(state, {
      event: "attendance_cast",
      visible: {
        nullifier: short(nullifier, 12),
        // The sealed proof is raw bytes with byte 0 == 1 ("present") — the
        // presence flag is public from the moment of cast; only the holder's
        // identity is sealed. The count is therefore public before close.
        sealedProof: b64url(sealed).slice(0, 18) + "…",
      },
      hidden: ["holder identity", "ticket secret"],
    });
    return { nullifier, sealed };
  }

  /** Attempt a second cast to demonstrate rejection (uses same ticket). */
  async function attemptDoubleAttendance(state, ticketId) {
    const ticket = state.tickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.status !== "attended") {
      throw new Error("Need a ticket that already attended to demo double-attendance rejection.");
    }
    const cred = state.credentials[ticketId];
    const nullifier = hex(
      await sha256Bytes(concatBytes(enc.encode("ms:nullifier:"), state.meeting.meetingIdBytes, cred.nullifierSeed))
    );
    if (state.nullifiers.has(nullifier)) {
      const err = new Error("REJECTED: nullifier already spent (double attendance).");
      err.code = "DOUBLE_ATTENDANCE";
      log(state, err.message, "bad");
      pushChain(state, {
        event: "cast_rejected",
        visible: { nullifier: short(nullifier, 12), reason: "nullifier_spent" },
        hidden: ["holder"],
      });
      throw err;
    }
    // unreachable if status attended
    return castAttendance(state, ticketId);
  }

  function closeMeeting(state) {
    if (state.phase !== "open") throw new Error("Meeting is not open.");
    // Known sim limitation: the deadline label is display-only. The template
    // enforces deadline_epoch at close (lib.rs:145); the sim has no epoch
    // clock, so it closes immediately. See README "Known sim limitations".
    state.phase = "closed";
    log(state, "Meeting closed — session key unlocked for tally", "ok");
    pushChain(state, {
      event: "meeting_closed",
      visible: { status: "closed", proofs: state.proofs.length },
      hidden: [],
    });
  }

  function revealAndTally(state) {
    if (state.phase === "tallied") {
      throw new Error("Already tallied.");
    }
    if (state.phase !== "closed") {
      throw new Error("Close the meeting before tally.");
    }
    const revealed = [];
    for (const p of state.proofs) {
      const present = unsealPresence(p.sealed, state.meeting.sessionKey);
      if (present) revealed.push({ nullifier: short(p.nullifier, 10), present: true });
    }
    state.attendance = { count: revealed.length, revealed, total: state.proofs.length };
    state.phase = "tallied";
    log(state, `Attendance: ${revealed.length} of ${state.tickets.length} ticket holders showed up`, "ok");
    pushChain(state, {
      event: "tally_revealed",
      visible: {
        attendanceCount: revealed.length,
        ticketCap: state.meeting.ticketCount,
        mintedTickets: state.tickets.length,
        totalProofs: state.proofs.length,
      },
      hidden: ["still no holder identities", "still no location"],
    });
    return state.attendance;
  }

  function reset(state) {
    const fresh = newEngine();
    Object.keys(state).forEach((k) => delete state[k]);
    Object.assign(state, fresh);
    log(state, "Simulation reset", "info");
  }

  function snapshot(state) {
    return {
      phase: state.phase,
      meeting: state.meeting
        ? {
            meetingId: state.meeting.meetingId,
            title: state.meeting.title,
            ticketCount: state.meeting.ticketCount,
            deadlineLabel: state.meeting.deadlineLabel,
            sessionKeyCommit: state.meeting.sessionKeyCommit,
          }
        : null,
      tickets: state.tickets.map((t) => ({
        id: t.id,
        index: t.index,
        commitment: t.commitment,
        status: t.status,
        claimLink: t.claimLink,
      })),
      proofs: state.proofs.length,
      nullifiers: state.nullifiers.size,
      attendance: state.attendance,
      log: state.log.slice(-40),
      chainView: state.chainView.slice(),
    };
  }

  global.MeetStoneSim = {
    newEngine,
    createMeeting,
    mintTickets,
    claimTicket,
    castAttendance,
    attemptDoubleAttendance,
    closeMeeting,
    revealAndTally,
    reset,
    snapshot,
    short,
  };
})(typeof window !== "undefined" ? window : globalThis);
