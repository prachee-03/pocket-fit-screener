// Screens every novel in demo/novels.json that has no saved report yet, exactly as the web form would,
// and saves each report to reports/. Pass --all to rescreen everything; pass --titles="A|B" to rescreen
// just those titles. Every call uses the single model set in MODEL (no fallback).
// Run: `npm run screen-batch`
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { screenNovel } from "../lib/pipeline.js";
import { toMarkdown } from "../lib/markdown.js";
import { formInput } from "../lib/demo.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const demo = path.join(root, "demo");
const reportsDir = path.join(root, "reports");
const args = process.argv.slice(2);
const rescreenAll = args.includes("--all");
const only = args.find((a) => a.startsWith("--titles="))?.slice("--titles=".length).split("|");

const novels = JSON.parse(await fs.readFile(path.join(demo, "novels.json"), "utf8"));
await fs.mkdir(reportsDir, { recursive: true });
const screened = new Set();
for (const f of (await fs.readdir(reportsDir)).filter((f) => f.endsWith(".json"))) {
  screened.add(JSON.parse(await fs.readFile(path.join(reportsDir, f), "utf8")).input.title);
}

const todo = novels.filter((n) => (only ? only.includes(n.title) : rescreenAll || !screened.has(n.title)));
console.log(`Screening ${todo.length} of ${novels.length} novels${todo.length < novels.length ? " (the rest already have reports)" : ""}.\n`);

const failures = [];
for (const [i, n] of todo.entries()) {
  const t0 = Date.now();
  console.log(`[${i + 1}/${todo.length}] ${n.title}`);
  try {
    const r = await screenNovel(await formInput(demo, n), (m) =>
      console.log(`    ${Math.round((Date.now() - t0) / 1000)}s  ${m}`),
    );
    await fs.writeFile(path.join(reportsDir, `${r.id}.json`), JSON.stringify(r, null, 2));
    await fs.writeFile(path.join(reportsDir, `${r.id}.md`), toMarkdown(r));
    console.log(
      `    → ${r.decision} (rule ${r.decisionRule}) ${r.weightedScore}/100 — ${r.decisionReasons.join("; ")}` +
        ` · quotes ${r.quoteCheck.verified}/${r.quoteCheck.total} · ${r.model}\n`,
    );
  } catch (err) {
    failures.push(n.title);
    console.log(`    ✗ FAILED: ${err.message}\n`);
  }
}

if (failures.length) {
  console.log(`Failed: ${failures.join(", ")}. Run again later to retry only these.`);
  process.exitCode = 1;
}
