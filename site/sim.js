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

  async function sha256Hex(data) {
    const buf = typeof data === "string" ? enc.encode(data) : data;
    const dig = await crypto.subtle.digest("SHA-256", buf);
    return [...new Uint8Array(dig)].map((b) => b.toString(16).padStart(2, "0")).join("");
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

  /** Simple XOR "seal" for demo (key = sessionKey). Not crypto for production.
   *  The sealed value is always the constant "1" = present. */
  function sealPresence(sessionKeyHex) {
    const key = enc.encode(sessionKeyHex.slice(0, 32).padEnd(32, "0"));
    const payload = enc.encode("1");
    const out = new Uint8Array(payload.length);
    for (let i = 0; i < payload.length; i++) out[i] = payload[i] ^ key[i % key.length];
    return b64url(out);
  }

  function unsealPresence(sealedB64, sessionKeyHex) {
    const pad = sealedB64.replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(pad + "===".slice((pad.length + 3) % 4));
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const key = enc.encode(sessionKeyHex.slice(0, 32).padEnd(32, "0"));
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ key[i % key.length];
    return new TextDecoder().decode(out) === "1";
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
    const n = Math.max(1, Math.min(64, Number(ticketCount) || 5));
    // The session key is the tap ceremony's fresh secret for this meeting.
    // In the sim it is generated here; in the real flow the stone + phone
    // derive it during the magnetic tap, in person.
    const sessionKey = await sha256Hex(randomBytes(32));
    const sessionKeyCommit = await sha256Hex(
      `ms:session:${(await sha256Hex(enc.encode("meeting:" + title + ":" + Date.now()))).slice(0, 16)}:${sessionKey}`
    );
    const meetingId = (await sha256Hex(enc.encode("meeting:" + title + ":" + Date.now()))).slice(0, 16);

    state.meeting = {
      meetingId,
      title: String(title).trim(),
      ticketCount: n,
      deadlineLabel: deadlineLabel || "demo-epoch+1",
      sessionKey,
      sessionKeyCommit,
      createdAt: Date.now(),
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
      const commitment = await sha256Hex(`ms:ticket:${state.meeting.meetingId}:${secret}`);
      const id = `t${i}`;
      // In the real flow this link is handed out by the tap ceremony, in person —
      // never posted publicly. The sim shows it so judges can play both sides.
      const claimLink = `meetstone:${state.meeting.meetingId}:${secret}`;
      state.tickets.push({
        id,
        index: i,
        secret,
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

    const nullifierSeed = await sha256Hex(`ms:nfseed:${state.meeting.meetingId}:${ticket.secret}`);
    const credentialId = (await sha256Hex(`ms:cred:${nullifierSeed}`)).slice(0, 20);
    ticket.status = "claimed";
    state.credentials[ticket.id] = { credentialId, nullifierSeed, claimedAt: Date.now() };

    log(state, `Claimed ${ticketId} → presence credential ${credentialId.slice(0, 8)}… (zero-balance path)`, "ok");
    pushChain(state, {
      event: "ticket_claimed",
      visible: {
        ticketCommitment: short(ticket.commitment, 12),
        credentialCommitment: short(credentialId, 10),
        feePath: "sponsor-pool / ticket self-pay (sim)",
      },
      hidden: ["who claimed", "nullifier seed", "link secret"],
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

    const nullifier = await sha256Hex(`ms:nullifier:${state.meeting.meetingId}:${cred.nullifierSeed}`);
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
        sealedProof: sealed.slice(0, 18) + "…",
      },
      hidden: ["plain presence", "holder identity", "ticket secret"],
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
    const nullifier = await sha256Hex(`ms:nullifier:${state.meeting.meetingId}:${cred.nullifierSeed}`);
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
    state.phase = "closed";
    log(state, "Meeting closed — session key unlocked for tally", "ok");
    pushChain(state, {
      event: "meeting_closed",
      visible: { status: "closed", proofs: state.proofs.length },
      hidden: [],
    });
  }

  function revealAndTally(state) {
    if (state.phase !== "closed" && state.phase !== "tallied") {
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
        ticketCap: state.tickets.length,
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
