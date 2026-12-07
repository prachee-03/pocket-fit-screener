import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { screenNovel } from "./lib/pipeline.js";
import { engineInfo } from "./lib/providers/index.js";
import { DIMENSIONS, DECISION_RULES } from "./lib/rubric.js";
import { toMarkdown } from "./lib/markdown.js";
import { DECISIONS, normaliseReport, rankReports, sheetRow, toCsv } from "./lib/sheet.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPORTS_DIR = path.join(here, "reports");
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json({ limit: "20mb" }));
app.use(express.static(path.join(here, "public")));

// In-memory job tracker: screening takes a few minutes, so the browser polls.
const jobs = new Map();

app.get("/api/rubric", (_req, res) => res.json({ dimensions: DIMENSIONS, rules: DECISION_RULES, engine: engineInfo() }));

app.post("/api/screen", (req, res) => {
  const input = req.body ?? {};
  if (!input.title?.trim() || !input.openingChapters?.trim()) {
    return res.status(400).json({ error: "Title and opening chapters are required." });
  }
  const jobId = `job-${Date.now()}`;
  const job = { status: "running", progress: ["Started"], reportId: null, error: null };
  jobs.set(jobId, job);

  screenNovel(input, (msg) => job.progress.push(msg))
    .then(async (report) => {
      await fs.mkdir(REPORTS_DIR, { recursive: true });
      await fs.writeFile(path.join(REPORTS_DIR, `${report.id}.json`), JSON.stringify(report, null, 2));
      await fs.writeFile(path.join(REPORTS_DIR, `${report.id}.md`), toMarkdown(report));
      job.status = "done";
      job.reportId = report.id;
      job.progress.push("Done");
    })
    .catch((err) => {
      console.error(err);
      job.status = "error";
      job.error = err.message || String(err);
    });

  res.json({ jobId });
});

app.get("/api/jobs/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: "Unknown job" });
  res.json(job);
});

async function loadReports() {
  await fs.mkdir(REPORTS_DIR, { recursive: true });
  const files = (await fs.readdir(REPORTS_DIR)).filter((f) => f.endsWith(".json"));
  const reports = await Promise.all(
    files.map(async (f) => JSON.parse(await fs.readFile(path.join(REPORTS_DIR, f), "utf8"))),
  );
  return rankReports(reports.map(normaliseReport));
}

app.get("/api/reports", async (_req, res) => {
  const reports = await loadReports();
  res.json(reports.map((r, i) => ({ id: r.id, createdAt: r.createdAt, pitch: r.judge.one_line_pitch, ...sheetRow(r, i + 1) })));
});

app.get("/api/reports/:id", async (req, res) => {
  const id = path.basename(req.params.id);
  try {
    res.json(normaliseReport(JSON.parse(await fs.readFile(path.join(REPORTS_DIR, `${id}.json`), "utf8"))));
  } catch {
    res.status(404).json({ error: "Report not found" });
  }
});

// Human review: the editor's own call and one-line reason, saved into the report JSON.
app.put("/api/reports/:id/review", async (req, res) => {
  const id = path.basename(req.params.id);
  const { myCall = "", myReason = "" } = req.body ?? {};
  if (myCall && !DECISIONS.includes(myCall)) {
    return res.status(400).json({ error: `myCall must be one of ${DECISIONS.join(", ")}` });
  }
  const file = path.join(REPORTS_DIR, `${id}.json`);
  let report;
  try {
    report = JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return res.status(404).json({ error: "Report not found" });
  }
  report.myCall = myCall;
  report.myReason = String(myReason).split("\n")[0].trim();
  await fs.writeFile(file, JSON.stringify(report, null, 2));
  await fs.writeFile(path.join(REPORTS_DIR, `${id}.md`), toMarkdown(normaliseReport(report)));
  res.json({ ok: true, myCall: report.myCall, myReason: report.myReason });
});

app.delete("/api/reports/:id", async (req, res) => {
  const id = path.basename(req.params.id);
  await Promise.all(
    [".json", ".md"].map((ext) => fs.rm(path.join(REPORTS_DIR, id + ext), { force: true })),
  );
  res.json({ ok: true });
});

// Scoring sheet for all screened titles, ranked, as CSV (opens in Excel / Sheets).
app.get("/api/scoring-sheet.csv", async (_req, res) => {
  const csv = toCsv(await loadReports());
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", 'attachment; filename="pocket-fit-scoring-sheet.csv"');
  res.send(csv);
});

app.listen(PORT, () => {
  console.log(`Pocket-fit screener running at http://localhost:${PORT}`);
  const e = engineInfo();
  console.log(e.available ? `  ✓ Model: ${e.model} (${e.label}) — no fallback` : `  ✗ ${e.error}`);
});
