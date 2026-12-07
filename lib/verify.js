// Anti-fluff check: every quote the agents cite must actually appear in the
// supplied chapters. Matching ignores case, whitespace, curly-vs-straight
// quotes and dash styles, since those differ between copy-paste sources.

function normalize(s) {
  return (s || "")
    .toLowerCase()
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[–—―]/g, "-")
    .replace(/…/g, "...")
    .replace(/["'*_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function makeQuoteChecker(...texts) {
  const corpus = normalize(texts.filter(Boolean).join("\n"));
  return (quote) => {
    let q = normalize(quote).replace(/^\.+|\.+$/g, "").trim();
    if (q.length < 8) return false;
    if (corpus.includes(q)) return true;
    // Allow an ellipsis inside the quote: every fragment must appear, in order.
    const parts = q.split(/\s*\.\.\.\s*/).filter((p) => p.length >= 8);
    if (parts.length < 2) return false;
    let from = 0;
    for (const p of parts) {
      const i = corpus.indexOf(p, from);
      if (i === -1) return false;
      from = i + p.length;
    }
    return true;
  };
}
