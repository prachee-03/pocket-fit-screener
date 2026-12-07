import { DIMENSIONS, normaliseConfidence } from "./rubric.js";

export const DECISIONS = ["GREENLIGHT", "HUMAN READ", "KILL"];

const COLUMN_FOR_DIM = {
  opening_promise: "promise", hook_density: "hooks", early_arc_shape: "arc",
  engine_durability: "engine", end_motivation: "endGame", romance_tension: "romance",
  audio_adaptability: "audio", us_market_fit: "usFit",
};

export const CSV_COLUMNS = [
  "rank", "title", "platform", "subgenre", "readCount",
  ...DIMENSIONS.map((d) => COLUMN_FOR_DIM[d.id]),
  "score", "decision", "decisionRule", "decisionReasons", "contentCheck",
  "lowConfidenceDims", "expansionNeededHours", "quotesVerified", "model", "myCall", "myReason",
];

// Fills fields that reports saved before the current rules don't have, so old and new
// reports render side by side. Old reports keep their old decision until re-screened.
export function normaliseReport(r) {
  const input = { ...r.input, subgenre: r.input.subgenre ?? r.input.genre ?? "", readCount: r.input.readCount ?? "" };
  const hours = r.estimatedSourceHours ?? r.lengthEstimate?.estimatedAudioHours ?? null;
  return {
    ...r,
    input,
    decisionRule: r.decisionRule ?? null,
    decisionReasons: r.decisionReasons ?? r.failedGates ?? [],
    contentCheck: r.contentCheck ?? false,
    warnings: r.warnings ?? [],
    lowConfidenceDims:
      r.lowConfidenceDims ??
      DIMENSIONS.filter((d) => normaliseConfidence(r.scores[d.id]?.confidence) === "low").map((d) => d.id),
    estimatedSourceHours: hours,
    expansionNeededHours: r.expansionNeededHours ?? (hours == null ? null : Math.round(Math.max(0, 100 - hours) * 10) / 10),
    myCall: r.myCall ?? "",
    myReason: r.myReason ?? "",
    judge: {
      ...r.judge,
      mainWeakness: r.judge.mainWeakness ?? r.judge.one_line_kill_reason ?? "",
      conditionsForAdaptation: r.judge.conditionsForAdaptation ?? "",
    },
  };
}

// Score descending, KILL titles at the bottom.
export function rankReports(reports) {
  return [...reports].sort(
    (a, b) => (a.decision === "KILL") - (b.decision === "KILL") || b.weightedScore - a.weightedScore,
  );
}

export function sheetRow(r, rank) {
  return {
    rank,
    title: r.input.title,
    platform: r.input.platform || "",
    subgenre: r.input.subgenre || "",
    readCount: r.input.readCount || "",
    ...Object.fromEntries(DIMENSIONS.map((d) => [COLUMN_FOR_DIM[d.id], r.scores[d.id]?.score ?? ""])),
    score: r.weightedScore,
    decision: r.decision,
    decisionRule: r.decisionRule ?? "",
    decisionReasons: r.decisionReasons.join("; "),
    contentCheck: r.contentCheck,
    lowConfidenceDims: r.lowConfidenceDims.map((id) => COLUMN_FOR_DIM[id]).join("; "),
    expansionNeededHours: r.expansionNeededHours ?? "",
    quotesVerified: `${r.quoteCheck.verified}/${r.quoteCheck.total}`,
    model: r.model,
    myCall: r.myCall,
    myReason: r.myReason,
  };
}

export function toCsv(reports) {
  const rows = rankReports(reports.map(normaliseReport)).map((r, i) => sheetRow(r, i + 1));
  return [CSV_COLUMNS, ...rows.map((row) => CSV_COLUMNS.map((c) => row[c]))]
    .map((row) => row.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
}
