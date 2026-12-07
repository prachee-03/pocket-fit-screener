import * as z from "zod";
import { DIMENSIONS } from "./rubric.js";

export const ReaderLog = z.object({
  chapters: z.array(
    z.object({
      chapter: z.string().describe('Chapter label as it appears, e.g. "Chapter 3"'),
      summary: z.string(),
      open_question: z.string(),
      ending_type: z.enum([
        "cliffhanger",
        "revelation",
        "reversal",
        "romantic_spike",
        "emotional_turn",
        "soft_close",
        "none",
      ]),
      end_hook_strength: z.number().int().min(0).max(3),
      ending_quote: z.string(),
      romance_beat: z.string(),
      audio_concerns: z.string(),
      ages: z.array(z.string()).describe("Stated ages of the main characters, verbatim; empty if none"),
      contentFlags: z.array(
        z.object({
          type: z.enum(["minor_in_romance", "non_consent", "beyond_platform_norms", "other"]),
          note: z.string(),
          quote: z.string().describe("Verbatim from the chapter"),
        }),
      ),
    }),
  ),
  central_question: z.string(),
  open_threads: z.array(z.string()),
  pacing_notes: z.string(),
});

const Evidence = z.object({
  quote: z.string(),
  chapter: z.string(),
});

const DimensionScore = z.object({
  score: z.number().int().min(1).max(10),
  rationale: z.string(),
  evidence: z.array(Evidence),
  confidence: z.string().describe("high | medium | low"), // normalised in code; anything else counts as low
});

// One required key per rubric dimension, so the judge can't skip any.
export const JudgeResult = z.object({
  scores: z.object(Object.fromEntries(DIMENSIONS.map((d) => [d.id, DimensionScore]))),
  opening_promise_statement: z.string(),
  central_engine: z.string(),
  strengths: z.array(z.string()),
  risks: z.array(z.string()),
  red_flags: z.array(z.string()),
  one_line_pitch: z.string(),
  mainWeakness: z.string().describe("One line"),
  conditionsForAdaptation: z.string(),
  human_check_questions: z.array(z.string()),
  contentGate: z.object({
    flagged: z.boolean(),
    type: z.string(),
    note: z.string(),
    evidence: z.array(Evidence),
  }),
});
