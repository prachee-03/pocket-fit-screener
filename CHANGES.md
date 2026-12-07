# Pocket-fit Screener — required changes

The Part 1 write-up now describes the behaviour below. The code must match it exactly.
Find the relevant files yourself. Keep everything else unchanged: the 8 dimensions, 1–10
scores, weights, quote verification, and report saving. When done, summarise what you
changed per section and run the acceptance tests in section 7.

---

## 1. Decision rules — replace the current decision logic

**Current:** KILL if score < 60 or any hard gate fails; GREENLIGHT ≥ 75; HUMAN READ 60–74.

**New:** computed in code only, never by the model. Evaluate in order; the first match wins.

Hard gates (thresholds unchanged):
- Hook Density < 5 — "Fails to grab"
- Story Engine Durability < 5 — "Can't last"
- Opening Promise Clarity < 4 — "No clear promise"

Rules:
1. Any hard gate fails AND that dimension's confidence is `medium` or `high` → **KILL**
2. Content gate flagged (section 2) → **HUMAN READ**, with `contentCheck: true`
3. Any hard gate fails AND that dimension's confidence is `low`, missing or unrecognised → **HUMAN READ**
4. Score ≥ 75 → **GREENLIGHT**
5. Score 60–74 → **HUMAN READ**
6. Score < 60 → **KILL**

Normalise confidence to lowercase `high | medium | low`; anything else counts as `low`.
No title is ever killed on a low-confidence score.

Every report must include:
- `decision`
- `decisionRule` — the rule number (1–6) that fired
- `decisionReasons` — readable strings naming each failed gate with its score and
  confidence, any content flag, and the score band

---

## 2. Content gate — new

**Definition:** romantic or sexual content involving a character under 18, or content beyond
US platform norms (for example, sexual content presented without consent).

**Reader agent** — add to each chapter's JSON output:
```json
"ages": ["stated ages of the main characters, verbatim; empty if none"],
"contentFlags": [
  {"type": "minor_in_romance | non_consent | beyond_platform_norms | other",
   "note": "short",
   "quote": "verbatim from the chapter"}
]
```
Add to the reader prompt:
> A mate bond recognised or rejected while a character is under 18 is NOT a flag unless the
> chapter contains romantic or sexual content involving that character. Record stated ages
> either way.

**Judge agent** — add to its output schema:
```json
"contentGate": {"flagged": false, "type": "", "note": "",
                "evidence": [{"chapter": 0, "quote": ""}]}
```

**Code:** `flagged = judge.contentGate.flagged OR any reader contentFlag of type minor_in_romance`.
Over-flagging is acceptable — it only routes to a human. Verify content-flag quotes exactly
like all other quotes.

---

## 3. Engine Durability — score the engine, not the length

a. **Remove from the judge's input entirely:** estimated source hours, total chapter count,
   and anything derived from word count. Code still computes them for the report.

b. **Replace the Engine Durability definition and anchors in the judge prompt with exactly:**
   - Question: "Is the central conflict renewable — rivals, secrets, power shifts, new arcs —
     or does the core question resolve early? Score the engine, not the length of the source."
   - 1 = "The core question visibly resolves early, or the conflict has nothing left to escalate."
   - 5 = "One conflict carries it; renewal relies on repeating the same beat."
   - 10 = "A layered engine — romance tension, external threat, secrets or identity reveals —
     each able to re-escalate in new arcs while the central question stays open."

c. **Add to the judge prompt:**
   > Pocket FM adapts and expands source novels. Do not use source length, word count,
   > chapter count or estimated audio hours in any score, rationale or weakness.

d. **Code computes and reports, outside scoring:**
   - `estimatedSourceHours` = total chapters × average words per chapter ÷ 9,000 (formula unchanged)
   - `expansionNeededHours` = max(0, 100 − estimatedSourceHours)

   Show "Expansion needed: ~X h" in the report and the sheet. It must never affect the score
   or the decision.

e. **Add a length-leak warning:** if the judge's Engine Durability rationale or `mainWeakness`
   mentions hours, length, word count or chapter count, add the report warning
   "Length used in reasoning — check this score". A simple keyword check is enough.

---

## 4. The judge must not issue a verdict

The judge currently writes a decision explanation that can contradict the code's decision
(for example "Acquire only with…" on a KILL title).

- Remove any instruction asking the judge to recommend acquire / pass / kill.
- Replace the decision-explanation field with `conditionsForAdaptation`: what would have
  to be true to adapt this title.
- Rename `killReason` to `mainWeakness` (one line).
- In the report, the verdict shown is the code's `decision` + `decisionReasons`. The judge's
  text sits underneath as analysis.

---

## 5. One model, no silent fallback

- Remove the automatic model fallback chain.
- Use one configured model (an environment variable such as `MODEL`).
- If a call fails or the model is overloaded, stop that title's run with a clear error and
  let me retry. Never call a different model.
- Record the exact model id used in every report (`model`) and in the ranked sheet and export.
- Keep lite models excluded.

---

## 6. Inputs, human review and the scoring sheet

- **Inputs:** make sure `subgenre` and `readCount` fields exist. `readCount` is stored and
  displayed but NEVER sent to either agent.
- **Human review:** per title, add editable fields `myCall` (GREENLIGHT / HUMAN READ / KILL)
  and `myReason` (one line), saved into that title's JSON report.
- **Ranking:** score descending, with KILL titles at the bottom.
- **CSV export** of the ranked sheet, with columns:
  `rank, title, platform, subgenre, readCount, promise, hooks, arc, engine, endGame, romance,
  audio, usFit, score, decision, decisionRule, decisionReasons, contentCheck,
  lowConfidenceDims, expansionNeededHours, quotesVerified, model, myCall, myReason`
  (`quotesVerified` as "verified/total").

---

## 7. Acceptance tests

Write automated tests for the decision function and prompt construction. Confidence in
brackets applies to the failing dimension.

| Case | Input | Expected |
|---|---|---|
| A | Hooks 4 (high), score 70 | KILL, rule 1 |
| B | Engine 4 (low), score 65 | HUMAN READ, rule 3 |
| C | Engine 4 (confidence missing), score 65 | HUMAN READ, rule 3 |
| D | Promise 3 (medium) | KILL, rule 1 |
| E | No gate fails, content flagged, score 85 | HUMAN READ, rule 2, `contentCheck: true` |
| F | Hooks 4 (high) and content flagged | KILL, rule 1 |
| G | No gate fails, no flags, score 80 | GREENLIGHT, rule 4 |
| H | No gate fails, no flags, score 65 | HUMAN READ, rule 5 |
| I | No gate fails, no flags, score 55 | KILL, rule 6 |
| J | Scores 8, 7, 8, 4, 4, 7, 8, 8 (dimension order 1–8) | total 65.0 |
| K | Judge prompt built for any title | contains no readCount, no estimated hours, no total chapter count |
| L | Model call fails | run stops; no other model is called; error shown |
| M | Engine rationale contains "hours" | report carries the length-leak warning |

---

## 8. After the changes

Re-run the three titles already screened — The War God Alpha's Arranged Bride, Shifted Fate,
and Rejecting the Alpha — on the single model. Their existing scores came from the old rules.
