// Acceptance tests from CHANGES.md section 7. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { DIMENSIONS, computeDecision, weightedScore } from "../lib/rubric.js";
import { JUDGE_SYSTEM, READER_SYSTEM, judgeUserPrompt } from "../lib/prompts.js";
import { ReaderLog, JudgeResult } from "../lib/schemas.js";
import { screenNovel, agentInput, LENGTH_LEAK_WARNING } from "../lib/pipeline.js";
import { getEngine } from "../lib/providers/index.js";
import * as gemini from "../lib/providers/gemini.js";
import * as claude from "../lib/providers/claude.js";
import { CSV_COLUMNS, toCsv } from "../lib/sheet.js";

// ---------- helpers ----------

const ID = {
  promise: "opening_promise", hooks: "hook_density", arc: "early_arc_shape", engine: "engine_durability",
  end: "end_motivation", romance: "romance_tension", audio: "audio_adaptability", us: "us_market_fit",
};

// Builds a full score set: the fixed dimensions as given, the rest filled with high-confidence
// scores (all >= the gate minimums) chosen so the weighted total is exactly `total`.
function scoresFor(fixed, total) {
  const scores = {};
  for (const [k, v] of Object.entries(fixed)) scores[ID[k]] = { ...v };
  const free = DIMENSIONS.filter((d) => !scores[d.id]);
  const min = (d) => (d.id === "opening_promise" ? 4 : d.id === "hook_density" || d.id === "engine_durability" ? 5 : 1);
  const target = total * 10;
  const fixedSum = DIMENSIONS.reduce((s, d) => s + (scores[d.id]?.score ?? 0) * d.weight, 0);
  const solve = (i, need) => {
    if (i === free.length) return need === 0 ? [] : null;
    const d = free[i];
    for (let v = 10; v >= min(d); v--) {
      const rest = free.slice(i + 1);
      const left = need - v * d.weight;
      if (left < rest.reduce((s, x) => s + min(x) * x.weight, 0)) continue;
      if (left > rest.reduce((s, x) => s + 10 * x.weight, 0)) break;
      const r = solve(i + 1, left);
      if (r) return [v, ...r];
    }
    return null;
  };
  const values = solve(0, target - fixedSum);
  assert.ok(values, `no score set reaches ${total}`);
  free.forEach((d, i) => (scores[d.id] = { score: values[i], confidence: "high" }));
  assert.equal(weightedScore(scores), total);
  return scores;
}

// ---------- decision rules (A–I) ----------

test("A: Hooks 4 (high), score 70 → KILL, rule 1", () => {
  const r = computeDecision(scoresFor({ hooks: { score: 4, confidence: "high" } }, 70));
  assert.equal(r.decision, "KILL");
  assert.equal(r.decisionRule, 1);
  assert.match(r.decisionReasons.join("\n"), /Fails to grab.*4\/10.*high confidence/);
});

test("B: Engine 4 (low), score 65 → HUMAN READ, rule 3", () => {
  const r = computeDecision(scoresFor({ engine: { score: 4, confidence: "low" } }, 65));
  assert.equal(r.decision, "HUMAN READ");
  assert.equal(r.decisionRule, 3);
  assert.match(r.decisionReasons.join("\n"), /Can't last.*4\/10.*low confidence/);
});

test("C: Engine 4 (confidence missing), score 65 → HUMAN READ, rule 3", () => {
  const r = computeDecision(scoresFor({ engine: { score: 4 } }, 65));
  assert.equal(r.decision, "HUMAN READ");
  assert.equal(r.decisionRule, 3);
});

test("C2: unrecognised confidence counts as low; case is normalised", () => {
  assert.equal(computeDecision(scoresFor({ engine: { score: 4, confidence: "very sure" } }, 65)).decisionRule, 3);
  assert.equal(computeDecision(scoresFor({ engine: { score: 4, confidence: " HIGH " } }, 65)).decisionRule, 1);
});

test("D: Promise 3 (medium) → KILL, rule 1", () => {
  for (const total of [50, 70, 80]) {
    const r = computeDecision(scoresFor({ promise: { score: 3, confidence: "medium" } }, total));
    assert.equal(r.decision, "KILL");
    assert.equal(r.decisionRule, 1);
  }
});

test("E: no gate fails, content flagged, score 85 → HUMAN READ, rule 2, contentCheck", () => {
  const r = computeDecision(scoresFor({}, 85), { contentFlagged: true, contentNote: "minor_in_romance" });
  assert.equal(r.decision, "HUMAN READ");
  assert.equal(r.decisionRule, 2);
  assert.equal(r.contentCheck, true);
  assert.match(r.decisionReasons.join("\n"), /Content flagged/);
});

test("F: Hooks 4 (high) and content flagged → KILL, rule 1", () => {
  const r = computeDecision(scoresFor({ hooks: { score: 4, confidence: "high" } }, 70), { contentFlagged: true });
  assert.equal(r.decision, "KILL");
  assert.equal(r.decisionRule, 1);
});

test("G: no gate fails, no flags, score 80 → GREENLIGHT, rule 4", () => {
  const r = computeDecision(scoresFor({}, 80));
  assert.deepEqual([r.decision, r.decisionRule, r.contentCheck], ["GREENLIGHT", 4, false]);
});

test("H: no gate fails, no flags, score 65 → HUMAN READ, rule 5", () => {
  const r = computeDecision(scoresFor({}, 65));
  assert.deepEqual([r.decision, r.decisionRule], ["HUMAN READ", 5]);
});

test("I: no gate fails, no flags, score 55 → KILL, rule 6", () => {
  const r = computeDecision(scoresFor({}, 55));
  assert.deepEqual([r.decision, r.decisionRule], ["KILL", 6]);
  assert.match(r.decisionReasons.at(-1), /Score 55 < 60/);
});

test("band edges: 75 → GREENLIGHT, 74.5 → HUMAN READ, 60 → HUMAN READ, 59.5 → KILL", () => {
  assert.equal(computeDecision(scoresFor({}, 75)).decisionRule, 4);
  assert.equal(computeDecision(scoresFor({}, 74.5)).decisionRule, 5);
  assert.equal(computeDecision(scoresFor({}, 60)).decisionRule, 5);
  assert.equal(computeDecision(scoresFor({}, 59.5)).decisionRule, 6);
});

// ---------- J: weighted total ----------

test("J: scores 8,7,8,4,4,7,8,8 → total 65.0", () => {
  const values = [8, 7, 8, 4, 4, 7, 8, 8];
  const scores = Object.fromEntries(DIMENSIONS.map((d, i) => [d.id, { score: values[i], confidence: "high" }]));
  assert.equal(weightedScore(scores), 65.0);
  assert.equal(computeDecision(scores).weightedScore, 65.0);
});

// ---------- fake model for pipeline tests ----------

const TEXT = `Chapter 1
Mara stood at the edge of the frozen lake and swore she would never bow to the Alpha again.
Chapter 2
The council gathered under the red moon and the old wolf whispered that the heir was alive.`;

const INPUT = {
  title: "Test Novel",
  platform: "Wattpad",
  subgenre: "Werewolf, rejected mate",
  readCount: "31.7M reads ZZREADS",
  totalChapters: "4321",
  synopsis: "A rejected mate returns.",
  openingChapters: TEXT,
};

function readerData({ flags = [] } = {}) {
  const ch = (n, quote) => ({
    chapter: `Chapter ${n}`, summary: "s", open_question: "q", ending_type: "cliffhanger", end_hook_strength: 2,
    ending_quote: quote, romance_beat: "", audio_concerns: "", ages: [], contentFlags: n === 1 ? flags : [],
  });
  return ReaderLog.parse({
    chapters: [
      ch(1, "swore she would never bow to the Alpha again"),
      ch(2, "the old wolf whispered that the heir was alive"),
    ],
    central_question: "q", open_threads: [], pacing_notes: "",
  });
}

function judgeData({ engineRationale = "Rivals and secrets keep renewing the conflict.", flagged = false, score = 7 } = {}) {
  const dim = (id) => ({
    score, confidence: "high",
    rationale: id === "engine_durability" ? engineRationale : "Solid.",
    evidence: [{ chapter: "Chapter 1", quote: "swore she would never bow to the Alpha again" }],
  });
  return JudgeResult.parse({
    scores: Object.fromEntries(DIMENSIONS.map((d) => [d.id, dim(d.id)])),
    opening_promise_statement: "p", central_engine: "e", strengths: [], risks: [], red_flags: [],
    one_line_pitch: "pitch", mainWeakness: "Thin middle.", conditionsForAdaptation: "c", human_check_questions: [],
    contentGate: flagged
      ? { flagged: true, type: "non_consent", note: "n", evidence: [{ chapter: "Chapter 2", quote: "the old wolf whispered that the heir" }] }
      : { flagged: false, type: "", note: "", evidence: [] },
  });
}

function fakeEngine({ reader = readerData(), judge = judgeData(), fail } = {}) {
  const calls = [];
  return {
    calls,
    label: "Fake", model: "fake-model-1", parallelReads: false,
    callStructured: async ({ system, user, schema }) => {
      calls.push({ system, user, role: schema === ReaderLog ? "reader" : "judge" });
      if (fail) throw new Error(fail);
      const data = schema === ReaderLog ? reader : judge;
      return { data: structuredClone(data), usage: { model: "fake-model-1", input_tokens: 1, output_tokens: 1 } };
    },
  };
}

// ---------- K: prompt construction ----------

test("K: judge prompt contains no readCount, no estimated hours, no total chapter count", async () => {
  const engine = fakeEngine();
  const report = await screenNovel(INPUT, () => {}, { engine });

  // Code still computes the length figures for the report…
  assert.ok(report.estimatedSourceHours > 0);
  assert.equal(report.expansionNeededHours, Math.round(Math.max(0, 100 - report.estimatedSourceHours) * 10) / 10);
  assert.equal(report.input.readCount, INPUT.readCount);

  // …but none of them reach either agent.
  const judgeCall = engine.calls.find((c) => c.role === "judge");
  assert.ok(judgeCall);
  // The required instruction forbidding length reasoning names "estimated audio hours"; it isn't data.
  const BAN = "Do not use source length, word count, chapter count or estimated audio hours in any score, rationale or weakness.";
  for (const c of engine.calls) {
    const prompt = (c.system + "\n" + c.user).replace(BAN, "");
    assert.doesNotMatch(prompt, /ZZREADS|31\.7M/, `${c.role} prompt leaks readCount`);
    assert.doesNotMatch(prompt, /4321/, `${c.role} prompt leaks total chapter count`);
    assert.doesNotMatch(prompt, /total chapters|chapters published/i, `${c.role} prompt mentions total chapters`);
    assert.doesNotMatch(prompt, /estimated (source|audio)|hours of (narrated )?audio|words per chapter/i, `${c.role} prompt leaks length`);
    assert.ok(!prompt.includes(String(report.estimatedSourceHours)), `${c.role} prompt contains the estimated hours`);
  }

  // Direct construction as well, even if a caller passes the raw input.
  const direct = judgeUserPrompt({ input: agentInput(INPUT), readerLogs: {} });
  assert.doesNotMatch(direct, /ZZREADS|4321|Total chapters/);
});

test("K2: judge prompt carries the new engine definition, length ban and no verdict request", () => {
  assert.ok(JUDGE_SYSTEM.includes("Is the central conflict renewable — rivals, secrets, power shifts, new arcs — or does the core question resolve early? Score the engine, not the length of the source."));
  assert.ok(JUDGE_SYSTEM.includes("1 = The core question visibly resolves early, or the conflict has nothing left to escalate."));
  assert.ok(JUDGE_SYSTEM.includes("5 = One conflict carries it; renewal relies on repeating the same beat."));
  assert.ok(JUDGE_SYSTEM.includes("10 = A layered engine — romance tension, external threat, secrets or identity reveals — each able to re-escalate in new arcs while the central question stays open."));
  assert.ok(JUDGE_SYSTEM.includes("Pocket FM adapts and expands source novels. Do not use source length, word count, chapter count or estimated audio hours in any score, rationale or weakness."));
  assert.doesNotMatch(JUDGE_SYSTEM, /100-200 hours/);
  const user = judgeUserPrompt({ input: agentInput(INPUT), readerLogs: {} });
  assert.doesNotMatch(user, /would you adapt|decision_explanation|kill_reason/i);
  assert.match(user, /conditionsForAdaptation/);
  assert.match(user, /mainWeakness/);
  assert.match(user, /contentGate/);
});

test("K3: reader prompt asks for ages and content flags with the mate-bond rule", async () => {
  const engine = fakeEngine();
  await screenNovel(INPUT, () => {}, { engine });
  const reader = engine.calls.find((c) => c.role === "reader");
  assert.ok(reader.user.includes("A mate bond recognised or rejected while a character is under 18 is NOT a flag unless the chapter contains romantic or sexual content involving that character. Record stated ages either way."));
  assert.match(reader.user, /contentFlags/);
  assert.match(READER_SYSTEM + reader.user, /ages/);
});

// ---------- L: model failure ----------

test("L: model call fails → run stops, no other model is called, error is surfaced", async () => {
  const engine = fakeEngine({ fail: "fake-model-1 call failed (model overloaded). No other model was tried — retry this title." });
  await assert.rejects(screenNovel(INPUT, () => {}, { engine }), /model overloaded.*retry this title/);
  assert.equal(engine.calls.length, 1, "pipeline stopped after the first failure");
  assert.ok(!engine.calls.some((c) => c.role === "judge"));
});

test("L2: Gemini 503 → one call on the configured model only, clear error", async () => {
  process.env.MODEL = "gemini-test-model";
  process.env.GEMINI_API_KEY = "test";
  const models = [];
  gemini.setClient({
    models: {
      generateContent: async ({ model }) => {
        models.push(model);
        throw Object.assign(new Error("overloaded"), { status: 503 });
      },
    },
  });
  const engine = getEngine();
  assert.equal(engine.model, "gemini-test-model");
  await assert.rejects(screenNovel(INPUT, () => {}, { engine }), /gemini-test-model call failed \(model overloaded\)\. No other model was tried/);
  assert.deepEqual(models, ["gemini-test-model"]);
});

test("L3: Claude failure → one call on the configured model only, no fallback params", async () => {
  process.env.MODEL = "claude-test-model";
  process.env.ANTHROPIC_API_KEY = "test";
  const requests = [];
  claude.setClient({
    messages: {
      stream: (req) => {
        requests.push(req);
        return { finalMessage: async () => { throw Object.assign(new Error("overloaded"), { status: 529 }); } };
      },
    },
  });
  await assert.rejects(screenNovel(INPUT, () => {}, { engine: getEngine() }), /claude-test-model call failed \(529\)/);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].model, "claude-test-model");
  assert.equal(requests[0].fallbacks, undefined);
  assert.equal(requests[0].betas, undefined);
});

test("L4: lite models are refused", () => {
  process.env.MODEL = "gemini-flash-lite-latest";
  assert.throws(() => getEngine(), /lite model/);
  delete process.env.MODEL;
});

// ---------- M: length-leak warning ----------

test("M: engine rationale mentioning hours → length-leak warning", async () => {
  const leak = await screenNovel(INPUT, () => {}, {
    engine: fakeEngine({ judge: judgeData({ engineRationale: "At about 11 hours of source it cannot carry the show." }) }),
  });
  assert.ok(leak.warnings.includes(LENGTH_LEAK_WARNING));
  assert.equal(LENGTH_LEAK_WARNING, "Length used in reasoning — check this score");

  const clean = await screenNovel(INPUT, () => {}, { engine: fakeEngine() });
  assert.deepEqual(clean.warnings, []);
});

// ---------- content gate, report fields, sheet ----------

test("content gate: reader minor_in_romance flag alone routes to HUMAN READ, quotes verified", async () => {
  const r = await screenNovel(INPUT, () => {}, {
    engine: fakeEngine({
      reader: readerData({ flags: [{ type: "minor_in_romance", note: "kiss at 16", quote: "stood at the edge of the frozen lake" }] }),
      judge: judgeData({ score: 9 }),
    }),
  });
  assert.deepEqual([r.decision, r.decisionRule, r.contentCheck], ["HUMAN READ", 2, true]);
  assert.equal(r.contentGate.readerFlags[0].verified, true);
  assert.equal(r.model, "fake-model-1");
  for (const k of ["decision", "decisionRule", "decisionReasons", "myCall", "myReason", "expansionNeededHours"]) assert.ok(k in r, k);
});

test("content gate: judge flag routes to HUMAN READ and its evidence is quote-checked", async () => {
  const r = await screenNovel(INPUT, () => {}, { engine: fakeEngine({ judge: judgeData({ score: 9, flagged: true }) }) });
  assert.equal(r.decisionRule, 2);
  assert.equal(r.contentGate.evidence[0].verified, true);
  assert.equal(r.quoteCheck.total, DIMENSIONS.length + 1);
});

test("sheet: CSV columns in the specified order, KILL titles ranked last", async () => {
  assert.deepEqual(CSV_COLUMNS, [
    "rank", "title", "platform", "subgenre", "readCount", "promise", "hooks", "arc", "engine", "endGame", "romance",
    "audio", "usFit", "score", "decision", "decisionRule", "decisionReasons", "contentCheck",
    "lowConfidenceDims", "expansionNeededHours", "quotesVerified", "model", "myCall", "myReason",
  ]);
  const go = await screenNovel({ ...INPUT, title: "Go" }, () => {}, { engine: fakeEngine({ judge: judgeData({ score: 8 }) }) });
  const kill = await screenNovel({ ...INPUT, title: "Killed" }, () => {}, { engine: fakeEngine({ judge: judgeData({ score: 4 }) }) });
  const hr = await screenNovel({ ...INPUT, title: "Maybe" }, () => {}, { engine: fakeEngine({ judge: judgeData({ score: 6 }) }) });
  kill.weightedScore = 99; // even a high-scoring KILL sinks to the bottom
  const lines = toCsv([kill, hr, go]).split("\n");
  assert.equal(lines[0], CSV_COLUMNS.map((c) => `"${c}"`).join(","));
  assert.deepEqual(lines.slice(1).map((l) => l.split(",")[1]), ['"Go"', '"Maybe"', '"Killed"']);
  assert.match(lines[1], /"8\/8"/); // quotesVerified as verified/total
});
