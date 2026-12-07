// Builds the Part 1 write-up (rubric, pipeline, memo, limitations)
// from the rubric, prompts and saved reports. Run: `npm run part1-doc`
// Output: Part1-writeup.html — open it in a browser, Select All, Copy, and paste into Word.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DIMENSIONS, DECISION_RULES } from "../lib/rubric.js";
import { normaliseReport, rankReports } from "../lib/sheet.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TARGET_TITLES = 10;

const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Newest report per title, ranked by score with KILL titles at the bottom.
const files = (await fs.readdir(path.join(root, "reports"))).filter((f) => f.endsWith(".json"));
const all = await Promise.all(
  files.map(async (f) => JSON.parse(await fs.readFile(path.join(root, "reports", f), "utf8"))),
);
const latest = new Map();
for (const r of all.sort((a, b) => a.createdAt.localeCompare(b.createdAt))) latest.set(r.input.title, r);
// Only reports screened under the current decision rules (they carry a decisionRule).
const reports = rankReports([...latest.values()].map(normaliseReport).filter((r) => r.decisionRule));

const td = (s, extra = "") => `<td style="border:1px solid #999;padding:4px 6px;vertical-align:top;${extra}">${s}</td>`;
const th = (s) => `<th style="border:1px solid #999;padding:4px 6px;background:#e8e4f2;text-align:left;vertical-align:top">${s}</th>`;
const table = (head, rows) =>
  `<table style="border-collapse:collapse;width:100%;font-size:10pt;margin:6px 0 12px">
<tr>${head.map(th).join("")}</tr>
${rows.map((r) => `<tr>${r.join("")}</tr>`).join("\n")}
</table>`;

const shortName = {
  opening_promise: "Promise", hook_density: "Hooks", early_arc_shape: "Arc",
  engine_durability: "Engine", end_motivation: "End-game", romance_tension: "Romance",
  audio_adaptability: "Audio", us_market_fit: "US fit",
};

function quotes(r, dimIds, max = 2) {
  const out = [];
  for (const id of dimIds) {
    for (const e of r.scores[id]?.evidence ?? []) {
      if (e.verified && out.length < max) out.push(`“${esc(e.quote)}” (${esc(e.chapter)})`);
    }
  }
  return out;
}

// ---------------- sections ----------------

const rubricRows = DIMENSIONS.map((d, i) => [
  td(`<b>${i + 1}. ${esc(d.name)}</b>`),
  td(`${d.weight}%`, "text-align:center"),
  td(esc(d.stage)),
  td(esc(d.question)),
  td(esc(d.rationale)),
]);

const anchorRows = DIMENSIONS.map((d) => [
  td(`<b>${esc(d.name)}</b>`), td(esc(d.anchors[1])), td(esc(d.anchors[5])), td(esc(d.anchors[10])),
]);

const top = reports.slice(0, 3);
const count = (d) => reports.filter((r) => r.decision === d).length;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lowDims = (r) => r.lowConfidenceDims.map((id) => shortName[id]).join(" and ");

const topBlocks = top
  .map((r, i) => {
    const s = (id) => r.scores[id]?.score;
    const strongest = [...DIMENSIONS].sort((a, b) => s(b.id) - s(a.id)).slice(0, 2);
    const q = quotes(r, strongest.map((d) => d.id).concat(DIMENSIONS.map((d) => d.id)), 2);
    return `<p style="margin:10px 0 2px"><b>${i + 1}. ${esc(r.input.title)} — ${esc(r.decision)} (rule ${r.decisionRule}), ${r.weightedScore}/100</b></p>
<ul style="margin:2px 0 8px">
<li><b>Pitch:</b> ${esc(r.judge.one_line_pitch)}</li>
<li><b>Scores:</b> ${DIMENSIONS.map((d) => `${shortName[d.id]} ${s(d.id)}`).join(" · ")}</li>
<li><b>Why this decision:</b> ${esc(r.decisionReasons.join("; "))}</li>
${r.contentCheck ? `<li><b>Content check required:</b> ${esc(r.contentGate?.note || "flagged content needs a policy review")}</li>` : ""}
${r.lowConfidenceDims.length ? `<li><b>Low confidence:</b> ${esc(lowDims(r))} (only ${esc(r.input.sectionsProvided.join(", "))} chapters supplied)</li>` : ""}
<li><b>Main weakness:</b> ${esc(r.judge.mainWeakness)}</li>
<li><b>Conditions for adaptation:</b> ${esc(r.judge.conditionsForAdaptation)}</li>
${q.length ? `<li><b>Evidence:</b> ${q.join("; ")}</li>` : ""}
${r.expansionNeededHours != null ? `<li><b>Expansion needed:</b> ~${r.expansionNeededHours} h (reported only; not scored)</li>` : ""}
${r.myCall ? `<li><b>My call:</b> ${esc(r.myCall)}${r.myReason ? ` — ${esc(r.myReason)}` : ""}</li>` : ""}
</ul>`;
  })
  .join("\n");

const killRows = reports
  .filter((r) => r.decision === "KILL")
  .map((r) => [
    td(`<b>${esc(r.input.title)}</b>`),
    td(r.weightedScore, "text-align:center"),
    td(`Rule ${r.decisionRule}: ${esc(r.decisionReasons.join("; "))}`),
    td(esc(r.judge.mainWeakness)),
  ]);

const statusNote =
  reports.length < TARGET_TITLES
    ? `<p style="background:#fff3cd;border:1px solid #e0c060;padding:6px"><b>[Draft — delete this note before submitting]</b> ${reports.length} of ${TARGET_TITLES} titles screened so far. Screen the rest in the app, then run <code>npm run part1-doc</code> again to refresh the memo.</p>`
    : "";

const memoIntro = `Of ${plural(reports.length, "title")} screened, ${
  count("GREENLIGHT") ? `<b>${count("GREENLIGHT")} cleared the bar for adaptation</b>` : "<b>none cleared the bar for adaptation</b>"
}; ${count("HUMAN READ")} go to a human read and ${plural(count("KILL"), "is", "are")} killed. The top three are ranked below by score, with KILL titles always last; kills follow with their reasons. Every verdict is computed in code from the scores; the judge's text is analysis only.`;

// ---- the pattern, computed from the saved reports ----
const reads = (r) => {
  const m = String(r.input.readCount || "").match(/([\d.]+)\s*([KM])/i);
  return m ? Number(m[1]) * (m[2].toUpperCase() === "M" ? 1e6 : 1e3) : null;
};
const withReads = reports.filter((r) => reads(r) != null);
const mostRead = withReads.reduce((a, b) => (reads(b) > reads(a) ? b : a), withReads[0]);
const leastRead = withReads.reduce((a, b) => (reads(b) < reads(a) ? b : a), withReads[0]);
const rankOf = (r) => reports.indexOf(r) + 1;
const flagged = reports.filter((r) => r.contentCheck);
const lowEngine = reports.filter((r) => r.lowConfidenceDims.includes("engine_durability"));
const quotesV = reports.reduce((n, r) => n + r.quoteCheck.verified, 0);
const quotesT = reports.reduce((n, r) => n + r.quoteCheck.total, 0);
const models = [...new Set(reports.map((r) => r.model))];
const leaks = reports.filter((r) => r.warnings.length);

const pattern = [
  withReads.length > 1 && mostRead !== reports[0]
    ? `Popularity did not predict fit: the most-read title, ${esc(mostRead.input.title)} (${esc(mostRead.input.readCount)}), ranks ${rankOf(mostRead)} of ${reports.length} (${esc(mostRead.decision)}), while the top-ranked ${esc(reports[0].input.title)}${reports[0] === leastRead ? ` has the fewest reads (${esc(leastRead.input.readCount)})` : ` has ${esc(reports[0].input.readCount)}`}.`
    : "",
  lowEngine.length
    ? `${lowEngine.length === reports.length ? "Every title" : plural(lowEngine.length, "title")} had Engine Durability scored at low confidence${lowEngine.every((r) => r.input.sectionsProvided.join() === "opening") ? " because only opening chapters were supplied" : ""}, so no title is killed on durability; the human read should focus on middle chapters.`
    : "",
  flagged.length
    ? `The content gate flagged ${plural(flagged.length, "title")} (${flagged.map((r) => esc(r.input.title)).join(", ")}); ${flagged.filter((r) => r.decisionRule === 2).map((r) => `${esc(r.input.title)} goes to a human read for that check even though its score of ${r.weightedScore} is below ${DECISION_RULES.humanRead}`).join("; ") || "these still need a policy review"}.`
    : "No content flags were raised.",
  `All ${reports.length} titles ran on one model (${models.map(esc).join(", ")}) with ${quotesV}/${quotesT} quotes verified${leaks.length ? `; ${plural(leaks.length, "report")} carries a length-leak warning` : " and no length-leak warnings"}.`,
].filter(Boolean).join(" ");

const nextSteps = [
  ...reports.filter((r) => r.decision === "HUMAN READ").map((r) =>
    `<li><b>${esc(r.input.title)}</b> — ${r.decisionRule === 2 ? "content and policy review first" : `editor reads the middle chapters to confirm ${esc(lowDims(r) || "the engine")}`}.</li>`),
  ...reports.filter((r) => r.decision === "GREENLIGHT").map((r) => `<li><b>${esc(r.input.title)}</b> — editor sign-off before acquisition.</li>`),
  ...(count("KILL") ? [`<li><b>Pass</b> on ${reports.filter((r) => r.decision === "KILL").map((r) => esc(r.input.title)).join(", ")}.</li>`] : []),
].join("\n");

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Part 1 — Selection at Scale</title></head>
<body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.4;max-width:1000px;margin:24px auto;color:#111">
${statusNote}
<h1 style="font-size:18pt">Part 1 · Business Problem — Selection at Scale</h1>

<h2 style="font-size:14pt">1. Approach</h2>
<p>The bottleneck is selection, not production: a human editor can read two or three candidates a week, and the catalogue needs far more. I built <b>Pocket-fit Screener</b>, an AI-agent pipeline that reads a web novel's free chapters, scores it against a Pocket-fit rubric with quoted evidence, verifies those quotes against the source, and outputs a decision a content head can act on.</p>
<p>The design principle: <b>the AI does the reading, code does the deciding.</b> Agents read chapter by chapter and score each dimension with evidence; the final verdict (weighted score, hard gates, GREENLIGHT / HUMAN READ / KILL) is computed by fixed rules in code, so it is consistent and auditable. Popularity on the source platform is recorded but never scored, because construction, not read count, predicts a bingeable 200-hour show.</p>

<h2 style="font-size:14pt">2. The Pocket-fit rubric</h2>
<p>Eight dimensions, each scored 1–10 against written anchors, weighted to a 0–100 score. They follow the listener's journey: <b>opening</b> (grab), <b>middle</b> (retain), <b>end</b> (keep paying to the finale), plus <b>craft</b> dimensions across the whole book.</p>
${table(["Dimension", "Weight", "Stage", "What the agent asks", "Why it matters"], rubricRows)}

<p><b>Scoring anchors.</b> So that a 7 means the same thing on every title, each dimension has written descriptions of what a 1, 5 and 10 look like:</p>
${table(["Dimension", "1 = ", "5 = ", "10 = "], anchorRows)}

<p><b>Decision rules (computed in code, not by the AI):</b></p>
<ul>
${DECISION_RULES.rules.map((x, n) => `<li><b>Rule ${n + 1}</b>: ${esc(x)}</li>`).join("\n")}
<li>Hard gates: ${DECISION_RULES.gates.map((g) => `${esc(g.reason)} (${esc(DIMENSIONS.find((d) => d.id === g.id).name)} &lt; ${g.min})`).join("; ")}. Evaluated in order; the first match wins. No title is killed on a low-confidence score.</li>
</ul>
<p>The gates encode a business truth: a show that doesn't grab in the first hour, or can't last, cannot be rescued by strengths elsewhere.</p>

<h2 style="font-size:14pt">3. The pipeline</h2>
<p><b>Input:</b> title, platform, tropes, total chapter count, synopsis, and three text sections: <b>opening chapters</b> (1–10, about the first hour of audio; required), a run of <b>middle chapters</b> (retention), and <b>late chapters</b> (end-game). Middle and late sections are optional, because many platforms paywall them; when they are missing the agent says so and marks those scores low confidence.</p>
${table(["Step", "Who", "What happens"], [
  [td("<b>1. Read</b>"), td("AI reader agent, one per section"), td("Goes chapter by chapter and logs: a one-line summary, the open question left for the listener, how the chapter ends (cliffhanger, revelation, reversal, romantic spike, soft close…), hook strength 0–3, the verbatim closing line, romance beats and anything hard to render in audio.")],
  [td("<b>2. Measure</b>"), td("Code"), td("Computes facts the model shouldn't guess: hook density (strong hook endings out of the first 10 chapters) and estimated source length (total chapters × average words per chapter ÷ ~9,000 words per audio hour).")],
  [td("<b>3. Judge</b>"), td("AI judge agent"), td("Receives the inputs, the reader logs, the measured facts and the raw text. Scores all 8 dimensions 1–10 with a rationale, 1–3 verbatim quotes each and a confidence level; writes the opening promise, story engine, strengths, risks, red flags, pitch, kill reason, decision explanation and questions for a human editor.")],
  [td("<b>4. Verify</b>"), td("Code"), td("Checks every quote the agents cite against the supplied text (ignoring curly quotes, dashes and spacing). Unverifiable quotes are flagged ⚠ in the report, which exposes invented evidence.")],
  [td("<b>5. Decide</b>"), td("Code"), td("Weighted score + hard gates (with confidence) + content gate → GREENLIGHT / HUMAN READ / KILL.")],
])}
<p><b>Agent setup.</b> Both agents return structured JSON validated against a fixed schema, so no dimension can be skipped. Every call uses one configured model (Gemini or Claude, set with <code>MODEL</code>); there is no fallback, so if the model fails or is overloaded the run stops and is retried. The exact model id is recorded in every report. "Lite" models are deliberately excluded: in testing, a lite model scored the same novel GREENLIGHT 80 against KILL 48.5 from the full model.</p>
<p><b>Reproducibility.</b> The pipeline is a small local web app (Node.js). To rerun on 10 new titles: install, add a free Gemini key, run <code>npm start</code>, paste or load each title's chapters, and the app ranks every screened title. Every run saves a full report (JSON with raw agent output plus a readable Markdown version). Setup steps are in the project README.</p>
<p><b>AI usage disclosure.</b> AI agents (Gemini) did all the reading and scoring shown here. I designed the rubric, weights, gates and prompts, chose the titles and judged the outputs.</p>

<h2 style="font-size:14pt">4. Recommendation memo</h2>
<p><b>To:</b> Content Head, Romantasy (US) &nbsp; <b>Re:</b> Screening results, ${reports.length} titles</p>
<p>${memoIntro}</p>
<p><b>Top ${top.length}</b></p>
${topBlocks}
<p><b>Kills</b></p>
${killRows.length ? table(["Title", "Score", "Why (rule)", "Main weakness"], killRows) : "<p>None.</p>"}
<p><b>The pattern.</b> ${pattern}</p>
<p><b>Recommended next steps</b></p>
<ul>
${nextSteps}
</ul>

<h2 style="font-size:14pt">5. Limitations — where the pipeline is blind</h2>
<ul>
<li><b>It only sees what it is given.</b> Most paid platforms give away 5–10 chapters, so durability and end-game are inferred from the synopsis and opening; those scores are marked low confidence. A gate failed on a low-confidence score should be confirmed by a human before a title is finally killed.</li>
<li><b>No listener data.</b> It predicts from craft, not retention curves. Weights and gates should be calibrated against Pocket FM's historical hits and flops.</li>
<li><b>Taste, voice and freshness.</b> Narrator fit, distinctiveness of voice, and whether a trope feels fresh or tired this month need a human ear.</li>
<li><b>Verification proves a quote exists, not that it was interpreted well.</b> An editor should spot-check the reasoning on finalists.</li>
<li><b>Model variance.</b> Scores move by about ±1–2 points between runs (Rejecting the Alpha: 48.5 then 47), and weaker models inflate scores. Borderline titles (60–80) should be run twice, on a capable model.</li>
<li><b>Not checked:</b> audio rights, whether the novel is complete, or content policy beyond what the agent flags.</li>
</ul>
<p><b>Where a human stays in the loop:</b> every HUMAN READ, every gate failed on low-confidence evidence, every GREENLIGHT before acquisition, and periodic calibration of weights against real performance data.</p>
<p><b>What I would build next:</b> automatic chapter ingestion where platform terms allow; batch mode (a folder of 50 titles in, a ranked sheet out); sampling every Nth chapter across long books to map where the story sags; calibrating weights against Pocket FM's retention data; and running each title twice, flagging any disagreement for a human.</p>
</body></html>
`;

const out = path.join(root, "Part1-writeup.html");
await fs.writeFile(out, html);
console.log(`Wrote ${out} (${reports.length} titles: ${reports.map((r) => `${r.input.title} ${r.decision} ${r.weightedScore}`).join("; ")})`);
