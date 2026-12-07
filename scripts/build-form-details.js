// Builds a paste-ready form-details.txt for every novel in demo/novels.json, plus demo/ALL-NOVELS.txt.
// Chapter ranges and word counts are read from each folder's .txt files.
// Run: `npm run form-details`
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSection, describeChapters as describe } from "../lib/demo.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const demo = path.join(root, "demo");
const novels = JSON.parse(await fs.readFile(path.join(demo, "novels.json"), "utf8"));

const LINE = "─".repeat(70);
const section = (folder, file) => readSection(path.join(demo, folder), file);

// Latest saved result per title, for the background notes.
const results = new Map();
for (const f of (await fs.readdir(path.join(root, "reports"))).filter((f) => f.endsWith(".json"))) {
  const r = JSON.parse(await fs.readFile(path.join(root, "reports", f), "utf8"));
  const prev = results.get(r.input.title);
  if (!prev || r.createdAt > prev.createdAt) results.set(r.input.title, r);
}

const index = [];
for (const [i, n] of novels.entries()) {
  const [opening, middle, late] = await Promise.all(
    ["opening.txt", "middle.txt", "late.txt"].map((f) => section(n.folder, f)),
  );
  const result = results.get(n.title);
  const box = (label, value) => `${label}:\n${value}\n`;
  const fileBlock = (s, labelNeeded) =>
    s
      ? `${labelNeeded ? `${box("Label box (type this)", describe(s.heads))}\n` : ""}${box("Load file", `${s.file}   (${describe(s.heads)} · ${s.words.toLocaleString()} words)`)}`
      : "Not available free on this platform — leave this section empty.\n";

  const doc = `NOVEL ${i + 1} OF ${novels.length} — ${n.title}
${n.demoSafe ? "" : "⚠ NOT FOR THE LIVE DEMO — see notes at the bottom.\n"}${LINE}
Copy each value into the matching box on the website form.
${LINE}

1 · ABOUT THE NOVEL

${box("Title", n.title)}
${box("Platform / URL", `${n.platform} — ${n.url} (by ${n.author})`)}
${box("Sub-genre / tropes", n.genre)}
${box("Total chapters published", n.totalChapters)}
${box("Read count", n.popularity)}
${box("Basic story / synopsis", n.synopsis)}
${LINE}
2 · OPENING CHAPTERS

${fileBlock(opening, false)}
${LINE}
3 · MIDDLE CHAPTERS

${fileBlock(middle, true)}
${LINE}
4 · LATE / ENDING CHAPTERS

${fileBlock(late, true)}
${LINE}
BACKGROUND (not for the form)

Author: ${n.author}
Source: ${n.platform}, ${n.popularity}
Downloaded: 2026-10-12, from the free chapters only. Author's notes (cover thanks, vote/comment requests, etc.) removed.
${n.notes.map((x) => `Note: ${x}`).join("\n")}${n.notes.length ? "\n" : ""}Last result: ${result ? `${result.decision} ${result.weightedScore}/100 (${result.model}, ${result.createdAt.slice(0, 10)})` : "not screened yet"}
`;
  await fs.writeFile(path.join(demo, n.folder, "form-details.txt"), doc);
  index.push({ i: i + 1, n, opening, middle, late, result });
}

const pad = (s, w) => String(s).padEnd(w);
const overview = `ALL NOVELS — screening set (${novels.length} titles)
${LINE}
Each folder in demo/ has form-details.txt (what to type) and the .txt files to load.

${pad("#", 3)}${pad("Title", 38)}${pad("Platform", 10)}${pad("Sections", 26)}Last result
${index
  .map(({ i, n, opening, middle, late, result }) =>
    `${pad(i, 3)}${pad(n.title + (n.demoSafe ? "" : " ⚠"), 38)}${pad(n.platform, 10)}${pad(
      [opening && "opening", middle && "middle", late && "late"].filter(Boolean).join(" + "),
      26,
    )}${result ? `${result.decision} ${result.weightedScore}` : "not screened yet"}`,
  )
  .join("\n")}

⚠ = not for the live demo (explicit content). Still useful as a red-flag test.
`;
await fs.writeFile(path.join(demo, "ALL-NOVELS.txt"), overview);
console.log(overview);
