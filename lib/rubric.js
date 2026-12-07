// Pocket-fit rubric for Romantasy (US) web-novel screening.
//
// Each dimension is scored 1-10 by the judge agent against the anchors below.
// Weights sum to 100. `stage` maps each dimension to the reader's journey:
// opening (grab), middle (retain), end (keep paying to the finale), and craft
// dimensions that apply across the whole book.

export const DIMENSIONS = [
  {
    id: "opening_promise",
    name: "Opening Promise Clarity",
    stage: "opening",
    weight: 15,
    question:
      "Within the first 1-2 chapters, can a listener state in one sentence what fantasy, emotion or transformation this show is promising them?",
    rationale:
      "Long-form audio is sold on its premise. If the promise is muddy in the first ~10 minutes, the listener has nothing to wait for and churns before the paywall.",
    anchors: {
      1: "No discernible promise by end of ch.2; world-building or backstory dump with no protagonist want or wound.",
      5: "Premise is identifiable but generic or arrives late (ch.3+); listener knows the genre but not why THIS story.",
      10: "A sharp, emotionally loaded promise lands in the first scene (e.g. rejected mate vows revenge; bride to the monster king) and is restated through action.",
    },
  },
  {
    id: "hook_density",
    name: "Hook Density (first ~8-10 chapters / first hour)",
    stage: "opening",
    weight: 20,
    question:
      "How many of the first 8-10 chapters end on a question, reversal, revelation or romantic spike that forces the next episode?",
    rationale:
      "Each chapter ≈ one episode. Pocket FM monetises the episode-to-episode click; the first hour decides whether a free listener becomes a payer.",
    anchors: {
      1: "Fewer than 2 in 10 chapters end with a pull; chapters close on soft resolutions or scene-setting.",
      5: "Roughly half the chapters end on a hook; some chapters are connective tissue with no forward pull.",
      10: "8+ of 10 chapters end on a genuine hook, and hooks escalate in stakes rather than repeating the same beat.",
    },
  },
  {
    id: "early_arc_shape",
    name: "Arc Shape of the First Three Hours",
    stage: "opening",
    weight: 10,
    question:
      "Across the opening chapters, is there a clear rising shape — inciting incident, escalation, a mid-point turn, and a first-act climax that opens a bigger question?",
    rationale:
      "Promo ads and the free-to-paid window cover roughly the first three hours. That block must play as a satisfying 'short film' that ends by opening the real story.",
    anchors: {
      1: "Flat or episodic; events don't build; no first-act turn in the provided chapters.",
      5: "Recognisable escalation but sagging middle chapters or a first-act turn that is predictable.",
      10: "Tight escalation with at least one major reversal, ending on a turn that reframes the premise and raises the stakes.",
    },
  },
  {
    id: "engine_durability",
    name: "Story Engine Durability",
    stage: "middle",
    weight: 20,
    question:
      "Is the central conflict renewable — rivals, secrets, power shifts, new arcs — or does the core question resolve early? Score the engine, not the length of the source.",
    rationale:
      "Revenue comes from deep unlocks. Many popular web novels resolve the core romance or revenge by mid-book and then drift — that kills the long tail.",
    anchors: {
      1: "The core question visibly resolves early, or the conflict has nothing left to escalate.",
      5: "One conflict carries it; renewal relies on repeating the same beat.",
      10: "A layered engine — romance tension, external threat, secrets or identity reveals — each able to re-escalate in new arcs while the central question stays open.",
    },
  },
  {
    id: "end_motivation",
    name: "End-Game Motivation (reasons to pay to the finale)",
    stage: "end",
    weight: 10,
    question:
      "Does the story keep big questions, mysteries or promised payoffs open late into the book so a paying listener is motivated to reach the end?",
    rationale:
      "The last third of the catalogue is where loyal payers spend most. A story needs held-back reveals (true identity, prophecy, final confrontation, the HEA) to pull them through.",
    anchors: {
      1: "Nothing meaningful left unresolved in later chapters; story is coasting or already wrapped.",
      5: "Some open threads, but stakes feel lower than the opening or the mystery is guessable.",
      10: "Late chapters keep escalating; at least one major mystery or payoff is deliberately withheld and clearly set up as the finale.",
    },
  },
  {
    id: "romance_tension",
    name: "Romance Tension & Couple Chemistry",
    stage: "craft",
    weight: 10,
    question:
      "Is the central couple's push-pull compelling (banter, forbidden/obstacle, power imbalance, slow burn) and does it carry emotional weight in most chapters?",
    rationale:
      "Romantasy listeners stay for the couple. Added dimension: fantasy world-building alone does not retain this audience.",
    anchors: {
      1: "Love interest absent or flat; romance is incidental to plot.",
      5: "Chemistry exists but tension resolves too fast or relies on repetitive misunderstandings.",
      10: "Magnetic, escalating push-pull with a clear obstacle; romantic beats land in most chapters and deepen over time.",
    },
  },
  {
    id: "audio_adaptability",
    name: "Audio Adaptability",
    stage: "craft",
    weight: 10,
    question:
      "Will this play well as narrated/voiced audio — dialogue-forward, manageable cast and POVs, clear scene transitions, minimal reliance on visual devices (texts, charts, system screens, heavy description)?",
    rationale:
      "A great read can be a bad listen. Too many similar names, constant POV hopping or visual gimmicks confuse ears and raise adaptation cost.",
    anchors: {
      1: "Dense description, many indistinct characters, frequent POV switches or visual-only devices that won't translate.",
      5: "Workable with an adapter's rewrite; some confusing stretches.",
      10: "Dialogue-driven, distinct voices, clean POV, emotionally clear scenes that would work with minimal changes.",
    },
  },
  {
    id: "us_market_fit",
    name: "US Audience Fit",
    stage: "craft",
    weight: 5,
    question:
      "Do tropes, setting, cultural references, prose quality and content level fit a US romantasy audience (werewolf/shifter, vampire, fae, mafia-fantasy, etc.) without heavy localisation or content that crosses platform lines?",
    rationale:
      "Sourcing is global but the listener is American. Strong localisation needs or problematic content add cost and risk.",
    anchors: {
      1: "Heavy cultural/translation friction, off-trend tropes, or content likely to breach platform guidelines.",
      5: "Fits the genre but needs noticeable localisation or a content pass.",
      10: "On-trend US romantasy tropes, natural English voice, content within platform norms.",
    },
  },
];

export const TOTAL_WEIGHT = DIMENSIONS.reduce((s, d) => s + d.weight, 0);

// Decision rules applied in code after the judge scores (never by the model).
// Evaluated in order; the first match wins.
export const DECISION_RULES = {
  greenlight: 75, // rule 4: score >= 75
  humanRead: 60, // rule 5: 60-74; rule 6: below 60 -> KILL
  // Hard gates: a show cannot work if it doesn't grab or can't last. A failed gate
  // only kills when the judge is confident (medium/high); otherwise a human reads it.
  gates: [
    { id: "hook_density", min: 5, reason: "Fails to grab" },
    { id: "engine_durability", min: 5, reason: "Can't last" },
    { id: "opening_promise", min: 4, reason: "No clear promise" },
  ],
  rules: [
    "Any hard gate fails with medium or high confidence → KILL",
    "Content gate flagged → HUMAN READ (content check)",
    "Any hard gate fails with low, missing or unrecognised confidence → HUMAN READ",
    "Score ≥ 75 → GREENLIGHT",
    "Score 60–74 → HUMAN READ",
    "Score < 60 → KILL",
  ],
};

export function normaliseConfidence(c) {
  const v = String(c ?? "").trim().toLowerCase();
  return v === "high" || v === "medium" ? v : "low";
}

export function weightedScore(scores) {
  const weighted =
    DIMENSIONS.reduce((sum, d) => sum + (scores[d.id]?.score ?? 0) * d.weight, 0) /
    (TOTAL_WEIGHT / 10); // 1-10 scale x weights -> 0-100
  return Math.round(weighted * 10) / 10;
}

export function computeDecision(scores, { contentFlagged = false, contentNote = "" } = {}) {
  const score = weightedScore(scores);

  const failed = DECISION_RULES.gates
    .filter((g) => (scores[g.id]?.score ?? 0) < g.min)
    .map((g) => ({
      ...g,
      score: scores[g.id]?.score ?? null,
      confidence: normaliseConfidence(scores[g.id]?.confidence),
    }));
  const confidentFails = failed.filter((g) => g.confidence !== "low");

  const band =
    score >= DECISION_RULES.greenlight
      ? `Score ${score} ≥ ${DECISION_RULES.greenlight}`
      : score >= DECISION_RULES.humanRead
        ? `Score ${score} in ${DECISION_RULES.humanRead}–${DECISION_RULES.greenlight - 1}`
        : `Score ${score} < ${DECISION_RULES.humanRead}`;

  let decision, decisionRule;
  if (confidentFails.length) [decision, decisionRule] = ["KILL", 1];
  else if (contentFlagged) [decision, decisionRule] = ["HUMAN READ", 2];
  else if (failed.length) [decision, decisionRule] = ["HUMAN READ", 3];
  else if (score >= DECISION_RULES.greenlight) [decision, decisionRule] = ["GREENLIGHT", 4];
  else if (score >= DECISION_RULES.humanRead) [decision, decisionRule] = ["HUMAN READ", 5];
  else [decision, decisionRule] = ["KILL", 6];

  const decisionReasons = [
    ...failed.map(
      (g) =>
        `${g.reason}: ${DIMENSIONS.find((d) => d.id === g.id).name} ${g.score ?? "—"}/10 (< ${g.min}), ${g.confidence} confidence`,
    ),
    ...(contentFlagged ? [`Content flagged for human check${contentNote ? `: ${contentNote}` : ""}`] : []),
    band,
  ];

  return {
    weightedScore: score,
    decision,
    decisionRule,
    decisionReasons,
    contentCheck: Boolean(contentFlagged),
    failedGates: failed.map((g) => g.reason),
  };
}

// Renders the rubric as text for the judge prompt.
export function rubricAsText() {
  return DIMENSIONS.map(
    (d) =>
      `### ${d.id} — ${d.name} (weight ${d.weight}%, stage: ${d.stage})
Question: ${d.question}
Why it matters: ${d.rationale}
Anchors: 1 = ${d.anchors[1]} | 5 = ${d.anchors[5]} | 10 = ${d.anchors[10]}`,
  ).join("\n\n");
}
