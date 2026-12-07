# Pocket-fit Screener

An AI agent that reads romantasy web novels and scores them for **Pocket FM long-form audio fit**. It answers the question: *will this grab a listener, hold them for 100+ hours, and keep them paying to the end?*

**Input →** title, synopsis, opening chapters, middle chapters, late chapters
**Rubric →** 8 weighted dimensions, each scored 1–10 against written anchors
**Output →** a score and reasons for each dimension (with verified quotes), a hook map, and a **final decision**: `GREENLIGHT` / `HUMAN READ` / `KILL`, with an explanation

---

## Run it

Every call uses **one model**, set by `MODEL` in `.env`. There is no silent fallback: if the model is overloaded or rate-limited, that title stops with an error and you retry it. Each report records the exact model that answered.

| Engine | Cost | Key |
|---|---|---|
| **Gemini Flash** (default) | Free tier, no card needed (20 requests per model per day per project) | <https://aistudio.google.com/apikey> |
| **Claude Opus** | Paid, roughly $0.30–$1.50 per novel | <https://console.anthropic.com> |

1. Install Node.js 22+.
2. In this folder:
   ```bash
   cp env-template.txt .env    # paste your key after GEMINI_API_KEY= (or ANTHROPIC_API_KEY=)
   npm install
   npm run check-gemini        # confirms the free key works and lists available models
   npm start
   ```
   On Windows PowerShell, use `copy` instead of `cp`, and `npm.cmd` if `npm` is blocked by the execution policy.
3. Open <http://localhost:3000>.

Screening one novel takes about 1–4 minutes and uses 2–4 requests (one reader call per chapter section, plus the judge). On the Gemini free tier, Google may use your inputs to improve its products.

## Try it in 5 minutes: the *Carmilla* sample

`demo/carmilla/` is a complete, ready-to-run sample: J. Sheridan Le Fanu's *Carmilla* (1872), a gothic vampire romance in the **public domain** ([Project Gutenberg #10007](https://www.gutenberg.org/ebooks/10007)), so it can be shared freely.

| File | What it is |
|---|---|
| `form-details.txt` | Every value to type into the form, field by field |
| `opening.txt` | Prologue + Chapters 1–6 (~13,300 words): the first-hour test |
| `middle.txt` | Chapters 7–10 (~5,900 words): does the story engine keep running? |
| `late.txt` | Chapters 13–16 (~5,600 words): are payoffs held back for the finale? |

**In the web app:** run `npm start`, copy the fields from `demo/carmilla/form-details.txt` into section 1, load the three `.txt` files with the file buttons, type the two chapter labels it shows, and click **Screen this novel**.

**Or from the command line:**
```bash
npm run screen-batch -- --titles="Carmilla"
```

**What you'll see:** a progress list while the agent reads each section chapter by chapter, then a report with:

- the final decision (**GREENLIGHT / HUMAN READ / KILL**), the numbered rule that decided it, and the weighted score out of 100
- a 1–10 score and written reasoning for each of the 8 dimensions, each backed by quotes marked ✓ verified (found word-for-word in the text) or ⚠ not found
- the opening promise, story engine, strengths, risks, any content flags, and questions a human editor should check
- a hook map showing how strongly each opening chapter ends

The report is saved to `reports/` (as JSON and readable Markdown) and appears in the app's **Scoring sheet** tab. Scores can move by a point or two between runs.

## Results on real web novels

The pipeline was run on romantasy titles from Wattpad and GoodNovel. Their saved reports (scores, reasoning and short verified quotes) are in `reports/` and show up in the **Scoring sheet** tab. Their chapter text is **not** included, because those novels are copyrighted. `demo/novels.json` and each `demo/<title>/form-details.txt` list the source links so you can fetch the free chapters yourself.

| Novel | Platform | Decision | Rule | Score | Deciding factor |
|---|---|---|---|---|---|
| My Vampire Professor | GoodNovel | **GREENLIGHT** | 4 | 75 | Score 75 ≥ 75 |
| The War God Alpha's Arranged Bride | GoodNovel | **HUMAN READ** | 5 | 73 | Score 73 in 60–74 |
| The Luna Queen's Rebirth | GoodNovel | **HUMAN READ** | 5 | 72.5 | Score 72.5 in 60–74 |
| Alpha's Second Chance | GoodNovel | **HUMAN READ** | 2 | 56.5 | Content gate: minor_in_romance |
| Shifted Fate | GoodNovel | **KILL** | 1 | 48.5 | Fails to grab (confident gate failure) |

All judged by `gemini-3.8-flash`. Rules: 1 = confident gate failure → KILL, 2 = content flagged → HUMAN READ, 3 = low-confidence gate failure → HUMAN READ, 4 = score ≥ 75 → GREENLIGHT, 5 = 60–74 → HUMAN READ, 6 = below 60 → KILL. The other titles in `demo/novels.json` have not been screened under the current rules yet.

## Screen your own novel

1. Copy the free chapters from the novel's page into three plain-text files: opening (chapters 1–10), a run of 3–5 middle chapters, and 3–5 late chapters. Start each chapter with a heading line such as `Chapter 12` so the agent can cite it.
2. Paste the title, platform, tropes, chapter count and synopsis into the form, load the files, and screen it.
3. To screen many titles at once, add a folder per title under `demo/` with the same three files, add an entry to `demo/novels.json`, and run `npm run screen-batch`. It screens every title without a report.

## How to screen a title

| Field | What to paste | Why |
|---|---|---|
| Title, platform, tropes, total chapters | From the novel's page | Context for the judge |
| Synopsis | The blurb, or your own 3–5 line plot summary | Lets the judge reason about the long arc |
| **Opening chapters** (required) | Chapters 1–10, with their "Chapter N" headings | ≈ first hour of audio: promise, hooks, early arc |
| **Middle chapters** | 3–5 consecutive chapters from about the middle of what's free | Does the story engine still run? |
| **Late chapters** | The latest or final 3–5 free chapters | Are big mysteries still open to keep users paying? |

You can paste the text or load a `.txt` file. If the middle or late chapters aren't free, leave them blank: the agent will score durability and end-game from the synopsis and mark those scores **low confidence**.

When you've screened all 10 titles, open **Scoring sheet**, which ranks every title and has a **Download CSV** button.

---

## The pipeline

```
          ┌── Reader agent: opening chapters ──┐
input ──► ├── Reader agent: middle chapters  ──┼──► Judge agent ──► Verify + decide (code) ──► report
          └── Reader agent: late chapters    ──┘
```

| Step | Who | What it does | Where |
|---|---|---|---|
| 1. Read | AI engine (one call per section; parallel on Claude, sequential on Gemini free tier) | Goes chapter by chapter: summary, open question, how the chapter ends, hook strength 0–3, the verbatim closing line, romance beat, audio concerns | `lib/prompts.js` → `READER_SYSTEM` |
| 2. Judge | AI engine (Claude at effort `high`) | Gets the user inputs, the reader logs and the raw text. Scores each rubric dimension 1–10 with a rationale, verbatim quotes and a confidence level. Writes the decision explanation, pitch, kill reason, risks and questions for a human | `lib/prompts.js` → `JUDGE_SYSTEM` |
| 3. Verify | Code | Checks that every quote actually appears in the supplied text and flags any that don't. This catches made-up evidence | `lib/verify.js` |
| 4. Decide | Code | Computes the weighted score (0–100), applies hard gates and outputs the decision. The AI does not choose the verdict | `lib/rubric.js` → `computeDecision` |

- **Model:** one configured model, set with `MODEL` (e.g. `gemini-flash-latest` or `claude-opus-5-5`). The engine code is in `lib/providers/`; the prompts and rubric are the same for both. The exact model id is recorded in every report, the sheet and the CSV.
- **Structured outputs:** both agents must return JSON matching the schemas in `lib/schemas.js`, so no dimension can be skipped.
- **No fallback:** if the model fails, declines or is overloaded, that title's run stops with an error; retry it. A different model is never called. Lite models are refused.
- **Saved reports:** every report is saved to `reports/` as `.json` (raw output, including the reader logs) and `.md` (readable, ready to paste into a submission).

### Decision rules

Computed in code only (`lib/rubric.js` → `computeDecision`). Hard gates: Hook density < 5 (*fails to grab*), Story engine durability < 5 (*can't last*), Opening promise < 4 (*no clear promise*). Evaluated in order; the first match wins:

1. Any hard gate fails with `medium` or `high` confidence → **KILL**
2. Content gate flagged (romance/sexual content involving a minor, or content beyond US platform norms) → **HUMAN READ**, `contentCheck: true`
3. Any hard gate fails with `low`, missing or unrecognised confidence → **HUMAN READ**
4. Score ≥ 75 → **GREENLIGHT**
5. Score 60–74 → **HUMAN READ**
6. Score < 60 → **KILL**

Every report carries `decision`, `decisionRule` and `decisionReasons`. Source length is reported as "Expansion needed: ~X h" but never scored or shown to the judge.

Run the acceptance tests with `npm test`.

## The rubric

| # | Dimension | Weight | Stage | Why it matters |
|---|---|---|---|---|
| 1 | Opening promise clarity | 15% | Opening | Audio is sold on its premise. A muddy promise in the first ~10 minutes means churn before the paywall. |
| 2 | Hook density (first 8–10 chapters) | 20% | Opening | One chapter ≈ one episode. The episode-to-episode click is the business model. |
| 3 | Arc shape of the first three hours | 10% | Opening | The free and promo window needs to play like a short film that opens the real story. |
| 4 | Story engine durability | 20% | Middle | Revenue is in deep unlocks. Stories that resolve their core question early lose the long tail. |
| 5 | End-game motivation | 10% | End | Withheld reveals and promised payoffs pull loyal payers through the last third. |
| 6 | Romance tension & chemistry | 10% | Craft | *Added:* romantasy listeners stay for the couple, not the world-building. |
| 7 | Audio adaptability | 10% | Craft | A great read can be a bad listen: POV-hopping, look-alike names and visual devices. |
| 8 | US audience fit | 5% | Craft | Trope fit, localisation cost and content risk for a US audience. |

The full anchors (what a 1, 5 and 10 look like for each dimension) are in `lib/rubric.js` and on the **Rubric** tab of the app.

---

## Limitations (where a human must stay in the loop)

- **It only sees what you paste.** The agent judges construction from samples, so 10 opening chapters plus two short samples can't prove that a 400-chapter book holds up. Durability scores carry a confidence level for this reason.
- **No listener data.** It predicts from craft, not from retention curves. Calibrate the weights against Pocket FM's real performance data once the team has screened a few dozen titles.
- **Taste and voice.** Narrator fit, how distinctive the prose voice is, and whether a trope feels fresh or tired in this month's market all need a human ear.
- **Quote verification proves a quote exists, not that it was interpreted correctly.** An editor should spot-check the reasoning on finalists.
- **Rights and availability** (who owns audio rights, whether the novel is complete) are not checked.
- **Consistency:** LLM scores can vary by ±1 between runs. For borderline titles (scores of 60–80), run the screen twice.

### What to build next

- Automatic chapter ingestion from a URL (where the platform's terms allow it)
- Batch mode: point it at a folder of 50 novels and get a ranked sheet back
- Calibrating the weights against historical Pocket FM hits and flops
- Sampling more points across a long novel (for example, every 50th chapter) to map where the story sags
