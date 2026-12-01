(function () {
  const S = MeetStoneSim;
  const state = S.newEngine();

  const $ = (id) => document.getElementById(id);
  const phasePill = $("phasePill");
  const hint = $("hint");
  const logBox = $("logBox");
  const chainBox = $("chainBox");
  const ticketList = $("ticketList");
  const ticketSelect = $("ticketSelect");
  const voterMsg = $("voterMsg");
  const tallyCard = $("tallyCard");
  const tallyBox = $("tallyBox");

  function setMsg(text, ok) {
    voterMsg.textContent = text || "";
    voterMsg.style.color = ok === false ? "var(--bad)" : ok ? "var(--ok)" : "var(--dim)";
  }

  function render() {
    const snap = S.snapshot(state);
    phasePill.textContent = snap.phase;
    phasePill.className = "pill " + (snap.phase === "open" ? "open" : snap.phase);

    // step strip: 1 idle, 2 open no tickets, 3 tickets unclaimed,
    // 4 claimed, 5 attended, 6 closed, 7 tallied (all done)
    let step = 1;
    if (snap.phase === "tallied") step = 7;
    else if (snap.phase === "closed") step = 6;
    else if (snap.phase === "open") {
      if (snap.tickets.some((t) => t.status === "attended")) step = 5;
      else if (snap.tickets.some((t) => t.status === "claimed")) step = 4;
      else if (snap.tickets.length) step = 3;
      else step = 2;
    }
    document.querySelectorAll("#steps li").forEach((li) => {
      const n = Number(li.dataset.step);
      li.classList.toggle("done", n < step);
      li.classList.toggle("active", n === step);
    });

    const hints = {
      idle: "1) Create a meeting → 2) Mint tickets → 3) Claim → 4) Cast attendance → 5) Try double attendance → 6) Close & tally.",
      open: snap.tickets.length
        ? "Claim a minted ticket, cast an attendance proof, then try double attendance. Close when ready."
        : "Mint claim tickets next — secrets stay off-chain; only commitments are “on chain”.",
      closed: "Reveal & tally to publish the attendance count (public from the first cast).",
      tallied: "Done. Reset to run another meeting. Compare with the chain panel.",
    };
    hint.textContent = hints[snap.phase] || hints.idle;

    $("btnMint").disabled = !(snap.phase === "open" && snap.tickets.length === 0 && snap.meeting);
    $("btnClaim").disabled = !(snap.phase === "open" && snap.tickets.length);
    $("btnCast").disabled = !(snap.phase === "open" && snap.tickets.length);
    $("btnDouble").disabled = !(snap.phase === "open" && snap.tickets.some((t) => t.status === "attended"));
    $("btnClose").disabled = !(snap.phase === "open");
    $("btnTally").disabled = !(snap.phase === "closed");
    ticketSelect.disabled = !snap.tickets.length;

    // ticket select
    const prev = ticketSelect.value;
    ticketSelect.innerHTML = "";
    snap.tickets.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = `${t.id} · ${t.status} · ${S.short(t.commitment, 8)}`;
      ticketSelect.appendChild(opt);
    });
    if ([...ticketSelect.options].some((o) => o.value === prev)) ticketSelect.value = prev;

    // ticket cards
    if (!snap.tickets.length) {
      ticketList.innerHTML = '<span class="dim">No tickets yet.</span>';
    } else {
      ticketList.innerHTML = snap.tickets
        .map(
          (t) => `<div class="ticket">
          <div><b>${t.id}</b> · <span class="status-${t.status}">${t.status}</span>
            · commitment <code>${S.short(t.commitment, 12)}</code></div>
          <div class="links"><span>${S.short(t.claimLink, 28)}</span><button class="copy ghost" data-link="${escapeHtml(t.claimLink)}">Copy</button></div>
        </div>`
        )
        .join("");
    }

    // log
    logBox.innerHTML = snap.log
      .slice()
      .reverse()
      .map((e) => `<div class="${e.kind}">• ${e.msg}</div>`)
      .join("") || '<div class="info">—</div>';

    // chain — escape before injecting into innerHTML: the visible payload
    // carries the organizer-supplied meeting title (JSON.stringify does
    // not HTML-escape), so an unescaped title would be live markup.
    chainBox.innerHTML = snap.chainView
      .slice()
      .reverse()
      .map((e) => {
        const vis = escapeHtml(JSON.stringify(e.visible, null, 2));
        const hid = (e.hidden || []).map((h) => `❌ ${h}`).join(" · ") || "—";
        return `<div style="margin-bottom:10px">
          <div><b>${e.event}</b></div>
          <pre class="visible-tag">${vis}</pre>
          <div class="hidden-tag mono">${hid}</div>
        </div>`;
      })
      .join("") || '<p class="dim">No public events yet.</p>';

    // attendance
    if (snap.attendance) {
      tallyCard.hidden = false;
      const a = snap.attendance;
      const total = Math.max(1, snap.tickets.length);
      const pct = Math.round((a.count / total) * 100);
      tallyBox.innerHTML =
        `<div class="tally-bar"><div style="width:140px">Showed up</div>
          <div class="bar" style="width:${Math.max(4, pct * 2)}px"></div>
          <b>${a.count}</b> <span class="dim">(${pct}% of ${snap.tickets.length} tickets)</span></div>` +
        `<p class="dim">Attendance proofs revealed: ${a.total}. No holder identities shown here — but the template's claim and cast both carry the ticket index and the same public key, so an observer can link them; the secret itself is never revealed. See docs/COMMIT-REVEAL.md.</p>`;
    } else {
      tallyCard.hidden = true;
      tallyBox.innerHTML = "";
    }
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async function wrap(fn) {
    setMsg("");
    try {
      await fn();
    } catch (e) {
      setMsg(e.message || String(e), false);
    }
    render();
  }

  $("btnCreate").onclick = () =>
    wrap(async () => {
      await S.createMeeting(state, {
        title: $("title").value,
        ticketCount: $("ticketCount").value,
        deadlineLabel: $("deadline").value,
      });
      setMsg("Meeting created. Mint tickets next.", true);
    });

  $("btnMint").onclick = () =>
    wrap(async () => {
      await S.mintTickets(state);
      setMsg(`Minted ${state.tickets.length} claim links. Pick a ticket and claim.`, true);
    });

  $("btnClaim").onclick = () =>
    wrap(async () => {
      const id = ticketSelect.value;
      await S.claimTicket(state, id);
      setMsg(`Claimed ${id}. You can cast an attendance proof.`, true);
    });

  $("btnCast").onclick = () =>
    wrap(async () => {
      const id = ticketSelect.value;
      await S.castAttendance(state, id);
      setMsg(`Attendance proof recorded for ${id}. Try double attendance to see rejection.`, true);
    });

  $("btnDouble").onclick = () =>
    wrap(async () => {
      const attended = state.tickets.find((t) => t.status === "attended");
      if (!attended) throw new Error("Cast at least one attendance first.");
      ticketSelect.value = attended.id;
      await S.attemptDoubleAttendance(state, attended.id);
    });

  $("btnClose").onclick = () =>
    wrap(async () => {
      S.closeMeeting(state);
      setMsg("Meeting closed. Reveal & tally when ready.", true);
    });

  $("btnTally").onclick = () =>
    wrap(async () => {
      S.revealAndTally(state);
      setMsg("Attendance published.", true);
    });

  $("btnReset").onclick = () =>
    wrap(async () => {
      S.reset(state);
      setMsg("Reset.", true);
    });

  // copy a claim link (delegated — ticket cards re-render every state change)
  ticketList.addEventListener("click", async (e) => {
    const btn = e.target.closest(".copy");
    if (!btn) return;
    const link = btn.dataset.link;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = link;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    btn.textContent = "Copied ✓";
    setTimeout(() => { btn.textContent = "Copy"; }, 1200);
  });

  render();
})();
