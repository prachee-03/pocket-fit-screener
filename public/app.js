const $ = (sel) => document.querySelector(sel);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let RUBRIC = null;
fetch("/api/rubric").then((r) => r.json()).then((d) => {
  RUBRIC = d;
  renderRubric();
  const e = d.engine;
  $("#engine").innerHTML = e.available
    ? `Model: <b>${esc(e.model)}</b> <small>(set with MODEL in .env · no fallback)</small>`
    : `<span class="err">${esc(e.error)}</span>`;
});

// ---------- tabs ----------
document.querySelectorAll(".tab").forEach((btn) =>
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
    $(`#view-${btn.dataset.view}`).classList.remove("hidden");
    if (btn.dataset.view === "sheet") loadSheet();
  }),
);

// ---------- form ----------
const form = $("#screen-form");

document.querySelectorAll('input[type="file"]').forEach((inp) =>
  inp.addEventListener("change", async () => {
    const file = inp.files[0];
    if (file) form.elements[inp.dataset.target].value = await file.text();
    updateWordCount();
  }),
);

function updateWordCount() {
  const wc = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);
  const o = wc(form.openingChapters.value), m = wc(form.middleChapters.value), e = wc(form.endingChapters.value);
  $("#word-count").textContent = `Words — opening: ${o.toLocaleString()} · middle: ${m.toLocaleString()} · late: ${e.toLocaleString()}`;
}
form.addEventListener("input", updateWordCount);

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const input = Object.fromEntries(new FormData(form).entries());
  delete input[""];
  $("#submit-btn").disabled = true;
  $("#report").innerHTML = "";
  const prog = $("#progress");
  prog.classList.remove("hidden");
  prog.innerHTML = `<div class="spinner"></div> Starting…`;

  try {
    const res = await fetch("/api/screen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const { jobId, error } = await res.json();
    if (error) throw new Error(error);

    const started = Date.now();
    while (true) {
      await new Promise((r) => setTimeout(r, 2500));
      const job = await (await fetch(`/api/jobs/${jobId}`)).json();
      const secs = Math.round((Date.now() - started) / 1000);
      prog.innerHTML = `<div class="spinner"></div> <b>Agent working… ${secs}s</b><ul>${job.progress
        .map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`;
      if (job.status === "error") throw new Error(job.error);
      if (job.status === "done") {
        prog.classList.add("hidden");
        await showReport(job.reportId);
        break;
      }
    }
  } catch (err) {
    prog.innerHTML = `<p class="err">Error: ${esc(err.message)}</p>`;
  } finally {
    $("#submit-btn").disabled = false;
  }
});

// ---------- report ----------
async function showReport(id) {
  const r = await (await fetch(`/api/reports/${id}`)).json();
  $("#report").innerHTML = renderReport(r);
  $("#report").scrollIntoView({ behavior: "smooth" });
}

function decisionClass(d) {
  return d === "GREENLIGHT" ? "go" : d === "HUMAN READ" ? "maybe" : "kill";
}

function renderReport(r) {
  const j = r.judge;
  const dims = RUBRIC.dimensions;
  const bars = dims.map((d) => {
    const s = r.scores[d.id];
    return `<div class="bar-row">
      <span class="bar-label">${esc(d.name)} <small>${d.weight}%</small></span>
      <span class="bar"><span style="width:${s.score * 10}%" class="${s.score >= 7 ? "go" : s.score >= 5 ? "maybe" : "kill"}"></span></span>
      <span class="bar-val">${s.score}/10</span>
    </div>`;
  }).join("");

  const detail = dims.map((d) => {
    const s = r.scores[d.id];
    return `<details class="dim">
      <summary><b>${esc(d.name)}</b> — ${s.score}/10 <span class="conf ${s.confidence}">${s.confidence} confidence</span>
        ${s.unevidenced ? '<span class="warn">no verified evidence</span>' : ""}</summary>
      <p>${esc(s.rationale)}</p>
      <ul class="quotes">${s.evidence.map((e) => `<li class="${e.verified ? "ok" : "bad"}">
        <span class="chip">${e.verified ? "✓ verified" : "⚠ not found in text"}</span>
        <i>${esc(e.chapter)}</i> — “${esc(e.quote)}”</li>`).join("")}</ul>
    </details>`;
  }).join("");

  const hook = (r.readerLogs.opening?.chapters ?? []).map((c) => `<tr>
      <td>${esc(c.chapter)}</td><td>${esc(c.ending_type.replace("_", " "))}</td>
      <td><span class="dots">${"●".repeat(c.end_hook_strength)}${"○".repeat(3 - c.end_hook_strength)}</span></td>
      <td>${esc(c.summary)}</td>
      <td class="${c.ending_quote_verified ? "" : "bad"}">“${esc(c.ending_quote)}”</td></tr>`).join("");

  const list = (arr) => (arr?.length ? `<ul>${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "<p class='hint'>None</p>");

  return `<div class="card report">
    <div class="verdict ${decisionClass(r.decision)}">
      <div>
        <div class="verdict-label">Final decision</div>
        <div class="verdict-value">${esc(r.decision)}</div>
      </div>
      <div class="score-big">${r.weightedScore}<small>/100</small></div>
    </div>
    <h2>${esc(r.input.title)}</h2>
    <p class="hint">${esc(r.input.platform || "")} · Sections read: ${r.input.sectionsProvided.join(", ")} ·
      Quotes verified: <b>${r.quoteCheck.verified}/${r.quoteCheck.total}</b> · ${r.durationSec}s · ${esc(r.model)}</p>
    <p class="hint">Sub-genre: ${esc(r.input.subgenre || "—")} · Read count: ${esc(r.input.readCount || "—")}
      ${r.expansionNeededHours != null ? ` · <b>Expansion needed: ~${r.expansionNeededHours} h</b> <small>(source ≈ ${r.estimatedSourceHours} h; not scored)</small>` : ""}</p>

    <h3>Why this decision <small class="hint">rule ${r.decisionRule ?? "—"}, computed in code</small></h3>
    <ul>${r.decisionReasons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    ${r.contentCheck ? `<p class="err">Content check required — a human must review the flagged content.</p>` : ""}
    ${r.warnings.map((w) => `<p class="err">⚠ ${esc(w)}</p>`).join("")}

    <h3>Judge analysis</h3>
    <div class="grid2">
      <div><h4>Conditions for adaptation</h4><p>${esc(j.conditionsForAdaptation || "—")}</p></div>
      <div><h4>Main weakness</h4><p>${esc(j.mainWeakness)}</p></div>
      <div><h4>Opening promise</h4><p>${esc(j.opening_promise_statement)}</p></div>
      <div><h4>Story engine</h4><p>${esc(j.central_engine)}</p></div>
      <div><h4>One-line pitch</h4><p>${esc(j.one_line_pitch)}</p></div>
    </div>

    <h3>Rubric scores</h3>
    ${bars}

    <h3>Reasons &amp; evidence</h3>
    ${detail}

    <div class="grid2">
      <div><h4>Strengths</h4>${list(j.strengths)}</div>
      <div><h4>Risks</h4>${list(j.risks)}</div>
      <div><h4>Red flags</h4>${list(j.red_flags)}</div>
      <div><h4>Human editor should check</h4>${list(j.human_check_questions)}</div>
    </div>

    <h3>Content gate</h3>
    ${renderContentGate(r.contentGate)}

    <h3>Hook map — opening chapters</h3>
    <p class="hint">Strong hook endings: <b>${r.hookMetrics.strongHookEndings}/${r.hookMetrics.chaptersLogged}</b> ·
      average strength ${r.hookMetrics.averageHookStrength ?? "—"}/3</p>
    <div class="table-wrap"><table><thead><tr><th>Chapter</th><th>Ending</th><th>Hook</th><th>What happens</th><th>Closing line</th></tr></thead>
    <tbody>${hook}</tbody></table></div>
  </div>`;
}

function renderContentGate(g) {
  if (!g) return "<p class='hint'>Not checked (screened before the content gate existed).</p>";
  const q = (e) => `<li class="${e.verified ? "ok" : "bad"}"><span class="chip">${e.verified ? "✓ verified" : "⚠ not found in text"}</span>
    <i>${esc(e.chapter)}</i> — “${esc(e.quote)}”${e.type ? ` <small>(${esc(e.type)}: ${esc(e.note)})</small>` : ""}</li>`;
  return `<p>${g.flagged ? '<b class="err">Flagged</b>' : "Not flagged"}${g.judgeFlagged ? ` — judge: ${esc(g.type)} · ${esc(g.note)}` : ""}</p>
    <ul class="quotes">${(g.evidence ?? []).map(q).join("")}${(g.readerFlags ?? []).map(q).join("")}</ul>`;
}

// ---------- scoring sheet ----------
async function loadSheet() {
  const rows = await (await fetch("/api/reports")).json();
  if (!rows.length) {
    $("#sheet").innerHTML = "<p class='hint'>No novels screened yet.</p>";
    return;
  }
  const dims = RUBRIC.dimensions;
  const calls = ["", "GREENLIGHT", "HUMAN READ", "KILL"];
  $("#sheet").innerHTML = `<div class="table-wrap"><table class="sheet">
    <thead><tr><th>#</th><th>Title</th><th>Sub-genre</th><th>Reads</th><th>Score</th><th>Decision</th>
      ${dims.map((d) => `<th title="${esc(d.name)}">${esc(shortName(d.id))}</th>`).join("")}
      <th>Why (rule)</th><th>Expansion</th><th>Quotes ✓</th><th>Model</th><th>My call</th><th>My reason</th><th></th></tr></thead>
    <tbody>${rows.map((r) => `<tr>
      <td>${r.rank}</td>
      <td><a href="#" data-open="${esc(r.id)}">${esc(r.title)}</a></td>
      <td class="small">${esc(r.subgenre)}</td>
      <td class="small">${esc(r.readCount)}</td>
      <td><b>${r.score}</b></td>
      <td><span class="pill ${decisionClass(r.decision)}">${esc(r.decision)}</span>${r.contentCheck ? ' <span class="warn">content check</span>' : ""}</td>
      ${dims.map((d) => `<td class="num">${r[SHEET_KEY[d.id]] ?? ""}</td>`).join("")}
      <td class="small">${esc(r.decisionReasons)}${r.decisionRule ? ` (rule ${r.decisionRule})` : " (old rules — re-screen)"}</td>
      <td class="small">${r.expansionNeededHours !== "" ? `~${r.expansionNeededHours} h` : "—"}</td>
      <td>${esc(r.quotesVerified)}</td>
      <td class="small">${esc(r.model)}</td>
      <td><select data-call="${esc(r.id)}">${calls.map((c) => `<option ${c === r.myCall ? "selected" : ""} value="${c}">${c || "—"}</option>`).join("")}</select></td>
      <td><input class="reason" data-reason="${esc(r.id)}" value="${esc(r.myReason)}" placeholder="one line" /></td>
      <td><button class="link" data-del="${esc(r.id)}">delete</button></td>
    </tr>`).join("")}</tbody></table></div>`;

  const saveReview = async (id) => {
    const body = {
      myCall: document.querySelector(`[data-call="${id}"]`).value,
      myReason: document.querySelector(`[data-reason="${id}"]`).value,
    };
    const res = await fetch(`/api/reports/${id}/review`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) alert((await res.json()).error);
  };
  document.querySelectorAll("[data-call]").forEach((el) => el.addEventListener("change", () => saveReview(el.dataset.call)));
  document.querySelectorAll("[data-reason]").forEach((el) => el.addEventListener("change", () => saveReview(el.dataset.reason)));

  document.querySelectorAll("[data-open]").forEach((a) =>
    a.addEventListener("click", async (e) => {
      e.preventDefault();
      document.querySelector('.tab[data-view="screen"]').click();
      await showReport(a.dataset.open);
    }),
  );
  document.querySelectorAll("[data-del]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (!confirm("Delete this report?")) return;
      await fetch(`/api/reports/${b.dataset.del}`, { method: "DELETE" });
      loadSheet();
    }),
  );
}

const SHEET_KEY = {
  opening_promise: "promise", hook_density: "hooks", early_arc_shape: "arc",
  engine_durability: "engine", end_motivation: "endGame", romance_tension: "romance",
  audio_adaptability: "audio", us_market_fit: "usFit",
};

function shortName(id) {
  return {
    opening_promise: "Promise", hook_density: "Hooks", early_arc_shape: "Arc",
    engine_durability: "Engine", end_motivation: "End", romance_tension: "Romance",
    audio_adaptability: "Audio", us_market_fit: "US fit",
  }[id] ?? id;
}

// ---------- rubric ----------
function renderRubric() {
  const { dimensions, rules } = RUBRIC;
  $("#rubric").innerHTML = `<h2>Pocket-fit rubric</h2>
    <p>Each dimension is scored 1–10 by the judge agent against the anchors, then combined by weight into a 0–100 score.
    The final decision is computed in code, not by the AI:</p>
    <p>Hard gates: ${rules.gates.map((g) => `${esc(g.reason)} (${esc(dimensions.find((d) => d.id === g.id).name)} &lt; ${g.min})`).join("; ")}.
    Evaluated in order; the first match wins:</p>
    <ol>${rules.rules.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
    <p class="hint">No title is ever killed on a low-confidence score. Source length is reported as "expansion needed" but never scored.</p>
    ${dimensions.map((d) => `<div class="rubric-dim">
      <h3>${esc(d.name)} <small>${d.weight}% · ${d.stage}</small></h3>
      <p><b>Question:</b> ${esc(d.question)}</p>
      <p><b>Why it matters:</b> ${esc(d.rationale)}</p>
      <table class="anchors"><tr><th>1</th><td>${esc(d.anchors[1])}</td></tr>
        <tr><th>5</th><td>${esc(d.anchors[5])}</td></tr>
        <tr><th>10</th><td>${esc(d.anchors[10])}</td></tr></table>
    </div>`).join("")}`;
}
