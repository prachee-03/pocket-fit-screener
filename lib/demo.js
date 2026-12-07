// Helpers for the demo/ screening set: reads each novel's chapter files and describes their chapter ranges.
import fs from "node:fs/promises";
import path from "node:path";

const HEADING = /^(Prologue|Epilogue|Chapter \d+)(:.*)?$/;

export async function readSection(dir, file) {
  try {
    const text = await fs.readFile(path.join(dir, file), "utf8");
    const heads = text
      .split("\n")
      .filter((l) => HEADING.test(l.trim()))
      .map((l) => l.trim().replace(/:.*$/, ""));
    return { file, text, heads, words: text.trim().split(/\s+/).length };
  } catch {
    return null;
  }
}

// ["Chapter 1", …, "Chapter 10"] -> "Chapters 1–10"; keeps Prologue/Epilogue and gaps.
export function describeChapters(heads) {
  const parts = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    parts.push(run.length === 1 ? `Chapter ${run[0]}` : `Chapters ${run[0]}–${run.at(-1)}`);
    run = [];
  };
  for (const h of heads) {
    const n = Number(h.match(/^Chapter (\d+)$/)?.[1]);
    if (n && (!run.length || n === run.at(-1) + 1)) run.push(n);
    else if (n) {
      flush();
      run.push(n);
    } else {
      flush();
      parts.push(h);
    }
  }
  flush();
  return parts.join(" + ");
}

// The exact inputs the web form would submit for one novel in demo/novels.json.
export async function formInput(demoDir, novel) {
  const dir = path.join(demoDir, novel.folder);
  const [opening, middle, late] = await Promise.all(
    ["opening.txt", "middle.txt", "late.txt"].map((f) => readSection(dir, f)),
  );
  return {
    title: novel.title,
    platform: `${novel.platform} — ${novel.url} (by ${novel.author})`,
    subgenre: novel.genre,
    readCount: novel.popularity,
    totalChapters: novel.totalChapters,
    synopsis: novel.synopsis,
    openingChapters: opening?.text ?? "",
    middleLabel: middle ? describeChapters(middle.heads) : "",
    middleChapters: middle?.text ?? "",
    endingLabel: late ? describeChapters(late.heads) : "",
    endingChapters: late?.text ?? "",
  };
}
