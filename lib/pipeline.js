import { READER_SYSTEM, readerUserPrompt, JUDGE_SYSTEM, judgeUserPrompt } from "./prompts.js";
import { ReaderLog, JudgeResult } from "./schemas.js";
import { DIMENSIONS, computeDecision, normaliseConfidence } from "./rubric.js";
import { makeQuoteChecker } from "./verify.js";
import { getEngine } from "./providers/index.js";

const SECTIONS = [
  { key: "opening", name: "Opening chapters (first hour)", field: "openingChapters" },
  { key: "middle", name: "Middle chapters (retention)", field: "middleChapters" },
  { key: "ending", name: "Late / ending chapters (end motivation)", field: "endingChapters" },
];

// Words that show the judge reasoned about source length, which it must not do.
const LENGTH_WORDS = /\b(hours?|hrs?|length|lengthy|word[- ]?counts?|chapter ?counts?|number of chapters|total chapters|\d+\s*chapters)\b/i;
export const LENGTH_LEAK_WARNING = "Length used in reasoning — check this score";

// `engine` can be passed in (tests); otherwise the single configured MODEL is used.
export async function screenNovel(input, onProgress = () => {}, { engine } = {}) {
  input = { ...input, subgenre: input.subgenre ?? input.genre };
  const provider = engine ?? getEngine();
  const callStructured = provider.callStructured;
  const started = Date.now();
  const usage = [];
  const provided = SECTIONS.filter((s) => input[s.field]?.trim());

  // Step 1 — READ: one reader agent per supplied section (in parallel when the engine allows).
  onProgress(`Engine: ${provider.label} · ${provider.model}`);
  onProgress(`Reading ${provided.length} section(s) chapter by chapter…`);
  const readSection = async (s) => {
    const { data, usage: u } = await callStructured({
      system: READER_SYSTEM,
      user: readerUserPrompt({
        title: input.title,
        synopsis: input.synopsis, // readCount is never sent to either agent
        sectionName: s.name,
        sectionText: input[s.field],
      }),
      schema: ReaderLog,
      effort: "medium",
    });
    usage.push({ step: `reader:${s.key}`, ...u });
    onProgress(`Finished reading: ${s.name}`);
    return [s.key, data];
  };
  const readerResults = [];
  if (provider.parallelReads) {
    readerResults.push(...(await Promise.all(provided.map(readSection))));
  } else {
    for (const s of provided) readerResults.push(await readSection(s));
  }
  const readerLogs = Object.fromEntries(readerResults);

  // Source length is computed in code for the report only. It is never shown to the
  // judge: Pocket FM expands source novels, so length must not affect any score.
  const lengthEstimate = estimateLength(input, readerLogs);

  // Step 2 — JUDGE: score against the rubric with evidence.
  onProgress("Scoring against the Pocket-fit rubric…");
  const { data: judge, usage: ju } = await callStructured({
    system: JUDGE_SYSTEM,
    user: judgeUserPrompt({ input: agentInput(input), readerLogs }),
    schema: JudgeResult,
    effort: "high",
  });
  usage.push({ step: "judge", ...ju });

  // Step 3 — VERIFY + DECIDE (deterministic code, not the model).
  onProgress("Verifying quotes and computing the decision…");
  const isReal = makeQuoteChecker(input.openingChapters, input.middleChapters, input.endingChapters);

  let quotesTotal = 0;
  let quotesVerified = 0;
  const scores = {};
  for (const d of DIMENSIONS) {
    const s = judge.scores[d.id];
    const evidence = s.evidence.map((e) => {
      const verified = isReal(e.quote);
      quotesTotal++;
      if (verified) quotesVerified++;
      return { ...e, verified };
    });
    scores[d.id] = { ...s, evidence, unevidenced: !evidence.some((e) => e.verified) };
  }

  // Hook density metric computed from the reader's per-chapter log of the opening.
  const openingLog = readerLogs.opening?.chapters ?? [];
  const firstTen = openingLog.slice(0, 10);
  const hookMetrics = {
    chaptersLogged: firstTen.length,
    strongHookEndings: firstTen.filter((c) => c.end_hook_strength >= 2).length,
    averageHookStrength: firstTen.length
      ? Math.round((firstTen.reduce((a, c) => a + c.end_hook_strength, 0) / firstTen.length) * 100) / 100
      : null,
  };
  const readerContentFlags = [];
  for (const section of Object.values(readerLogs)) {
    for (const c of section.chapters) {
      c.ending_quote_verified = isReal(c.ending_quote);
      for (const f of c.contentFlags ?? []) {
        f.verified = isReal(f.quote);
        readerContentFlags.push({ chapter: c.chapter, ...f });
      }
    }
  }

  // Content gate: the judge's flag, or any reader flag of a minor in a romantic/sexual scene.
  // Over-flagging is fine: it only routes the title to a human.
  const contentGate = {
    ...judge.contentGate,
    evidence: judge.contentGate.evidence.map((e) => {
      const verified = isReal(e.quote);
      quotesTotal++;
      if (verified) quotesVerified++;
      return { ...e, verified };
    }),
  };
  const minorFlags = readerContentFlags.filter((f) => f.type === "minor_in_romance");
  const contentFlagged = Boolean(contentGate.flagged) || minorFlags.length > 0;
  const contentNote = [
    contentGate.flagged ? [contentGate.type, contentGate.note].filter(Boolean).join(" — ") : "",
    ...minorFlags.map((f) => `reader: minor_in_romance (${f.chapter}) — ${f.note}`),
  ].filter(Boolean).join("; ");

  const decision = computeDecision(scores, { contentFlagged, contentNote });

  const warnings = [];
  if (LENGTH_WORDS.test(`${scores.engine_durability.rationale}\n${judge.mainWeakness}`)) {
    warnings.push(LENGTH_LEAK_WARNING);
  }
  const estimatedSourceHours = lengthEstimate?.estimatedAudioHours ?? null;

  return {
    id: `${Date.now()}-${slug(input.title)}`,
    createdAt: new Date().toISOString(),
    provider: provider.label,
    // The exact model id that answered (one configured model, no fallback).
    model: [...new Set(usage.map((u) => u.model ?? provider.model))].join(", "),
    durationSec: Math.round((Date.now() - started) / 1000),
    input: {
      title: input.title,
      platform: input.platform,
      subgenre: input.subgenre,
      readCount: input.readCount,
      totalChapters: input.totalChapters,
      synopsis: input.synopsis,
      middleLabel: input.middleLabel,
      endingLabel: input.endingLabel,
      sectionsProvided: provided.map((s) => s.key),
      wordCounts: Object.fromEntries(
        SECTIONS.map((s) => [s.key, wordCount(input[s.field])]),
      ),
    },
    ...decision,
    warnings,
    lowConfidenceDims: DIMENSIONS.filter((d) => normaliseConfidence(scores[d.id].confidence) === "low").map((d) => d.id),
    // Reported only; never affects the score or the decision.
    estimatedSourceHours,
    expansionNeededHours: estimatedSourceHours == null ? null : Math.round(Math.max(0, 100 - estimatedSourceHours) * 10) / 10,
    scores,
    contentGate: { ...contentGate, judgeFlagged: Boolean(contentGate.flagged), flagged: contentFlagged, readerFlags: readerContentFlags },
    hookMetrics,
    lengthEstimate,
    quoteCheck: { total: quotesTotal, verified: quotesVerified },
    judge: { ...judge, scores: undefined, contentGate: undefined },
    myCall: "", // human review, edited in the scoring sheet
    myReason: "",
    readerLogs,
    usage,
  };
}

// What the agents may see. Read count, total chapter count and word-count-derived
// figures are stored on the report but never reach a prompt.
export function agentInput(input) {
  const { readCount, totalChapters, genre, ...rest } = input;
  return { ...rest, subgenre: input.subgenre ?? genre };
}

function slug(s) {
  return (s || "untitled").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
}

// Narration runs at roughly 150 words a minute, so ~9,000 words per hour of audio.
const WORDS_PER_AUDIO_HOUR = 9000;

function estimateLength(input, readerLogs) {
  const chaptersRead = Object.values(readerLogs).reduce((n, s) => n + s.chapters.length, 0);
  const wordsRead = SECTIONS.reduce((n, s) => n + wordCount(input[s.field]), 0);
  const totalChapters = Number(String(input.totalChapters ?? "").match(/\d[\d,]*/)?.[0]?.replace(/,/g, ""));
  if (!chaptersRead || !totalChapters) return null;
  const avgWordsPerChapter = Math.round(wordsRead / chaptersRead);
  const totalWords = avgWordsPerChapter * totalChapters;
  return {
    totalChapters,
    avgWordsPerChapter,
    estimatedTotalWords: totalWords,
    estimatedAudioHours: Math.round((totalWords / WORDS_PER_AUDIO_HOUR) * 10) / 10,
  };
}

function wordCount(s) {
  return s?.trim() ? s.trim().split(/\s+/).length : 0;
}
