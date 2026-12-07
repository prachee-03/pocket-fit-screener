import { DIMENSIONS } from "./rubric.js";
import { normaliseReport } from "./sheet.js";

// Human-readable report saved next to the JSON — handy for pasting into the submission.
export function toMarkdown(r) {
  r = normaliseReport(r);
  const j = r.judge;
  const lines = [
    `# ${r.input.title} — Pocket-fit assessment`,
    "",
    `**Decision: ${r.decision}** (rule ${r.decisionRule ?? "—"}) · Weighted score **${r.weightedScore}/100** · Quotes verified ${r.quoteCheck.verified}/${r.quoteCheck.total}`,
    "",
    ...r.decisionReasons.map((x) => `- ${x}`),
    r.contentCheck ? "\n**Content check required** — a human must review the flagged content." : "",
    ...r.warnings.map((w) => `\n⚠️ **${w}**`),
    r.expansionNeededHours != null
      ? `\nExpansion needed: ~${r.expansionNeededHours} h (source ≈ ${r.estimatedSourceHours} h; reported only, not scored)`
      : "",
    "",
    `Platform: ${r.input.platform || "—"} · Sub-genre: ${r.input.subgenre || "—"} · Read count: ${r.input.readCount || "—"} · Sections read: ${r.input.sectionsProvided.join(", ")} · Model: ${r.model} · ${r.createdAt}`,
    "",
    `**My call:** ${r.myCall || "—"}${r.myReason ? ` — ${r.myReason}` : ""}`,
    "",
    "## Judge analysis",
    "",
    `**Conditions for adaptation:** ${j.conditionsForAdaptation}`,
    "",
    `**Main weakness:** ${j.mainWeakness}`,
    "",
    `**Opening promise:** ${j.opening_promise_statement}`,
    "",
    `**Story engine:** ${j.central_engine}`,
    "",
    `**Pitch:** ${j.one_line_pitch}`,
    "",
    "## Scores",
    "",
    "| Dimension | Weight | Score | Confidence |",
    "|---|---|---|---|",
    ...DIMENSIONS.map(
      (d) => `| ${d.name} | ${d.weight}% | ${r.scores[d.id].score}/10 | ${r.scores[d.id].confidence} |`,
    ),
    "",
    "## Evidence by dimension",
  ];

  for (const d of DIMENSIONS) {
    const s = r.scores[d.id];
    lines.push("", `### ${d.name} — ${s.score}/10`, s.rationale, "");
    for (const e of s.evidence) {
      lines.push(`- ${e.verified ? "✅" : "⚠️ unverified"} *${e.chapter}*: "${e.quote}"`);
    }
  }

  lines.push(
    "",
    "## Strengths",
    ...j.strengths.map((s) => `- ${s}`),
    "",
    "## Risks",
    ...j.risks.map((s) => `- ${s}`),
    "",
    "## Red flags",
    ...(j.red_flags.length ? j.red_flags.map((s) => `- ${s}`) : ["- None noted"]),
    "",
    "## Content gate",
    ...contentLines(r),
    "",
    "## For the human editor to check",
    ...j.human_check_questions.map((s) => `- ${s}`),
    "",
    "## Hook map (opening chapters)",
    "",
    `Strong hook endings: ${r.hookMetrics.strongHookEndings}/${r.hookMetrics.chaptersLogged} · Average hook strength: ${r.hookMetrics.averageHookStrength ?? "—"}/3`,
    "",
    "| Chapter | Ending | Strength | Closing line |",
    "|---|---|---|---|",
    ...(r.readerLogs.opening?.chapters ?? []).map(
      (c) =>
        `| ${c.chapter} | ${c.ending_type} | ${c.end_hook_strength}/3 | ${c.ending_quote_verified ? "" : "⚠️ "}${c.ending_quote.replace(/\|/g, "/")} |`,
    ),
  );

  return lines.join("\n") + "\n";
}

function contentLines(r) {
  const g = r.contentGate;
  if (!g) return ["- Not checked (screened before the content gate existed)"];
  const out = [`- ${g.flagged ? "**Flagged**" : "Not flagged"}${g.judgeFlagged ? ` · judge: ${g.type} — ${g.note}` : ""}`];
  for (const e of g.evidence ?? []) out.push(`  - ${e.verified ? "✅" : "⚠️ unverified"} *${e.chapter}*: "${e.quote}"`);
  for (const f of g.readerFlags ?? []) {
    out.push(`- Reader flag (${f.chapter}) ${f.type}: ${f.note} — ${f.verified ? "✅" : "⚠️ unverified"} "${f.quote}"`);
  }
  return out;
}
