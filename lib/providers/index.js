import * as claude from "./claude.js";
import * as gemini from "./gemini.js";

// One configured model for every call. There is no fallback: if the model fails or is
// overloaded, the run stops with an error and the user retries. The provider is picked
// from the model id (claude-* or gemini-*).
const PROVIDERS = { gemini, claude };

export function configuredModel() {
  if (process.env.MODEL?.trim()) return process.env.MODEL.trim();
  if (gemini.available()) return gemini.defaultModel;
  if (claude.available()) return claude.defaultModel;
  return null;
}

export function getEngine(model = configuredModel()) {
  if (!model) throw new Error("No model configured. Set MODEL and GEMINI_API_KEY or ANTHROPIC_API_KEY in .env");
  // "Lite" models are excluded: in testing they inflated scores badly.
  if (/lite/i.test(model)) throw new Error(`Model "${model}" is a lite model, which is not allowed. Set MODEL to a full model.`);
  const p = Object.values(PROVIDERS).find((x) => model.startsWith(`${x.name}-`));
  if (!p) throw new Error(`Unknown model "${model}". MODEL must start with "claude-" or "gemini-".`);
  if (!p.available()) throw new Error(`${p.label} has no API key set in .env (needed for ${model})`);
  return {
    name: p.name,
    label: p.label,
    model,
    parallelReads: p.parallelReads,
    callStructured: (args) => p.callStructured({ ...args, model }),
  };
}

// For the UI: the single model this server will use, or why it can't run.
export function engineInfo() {
  try {
    const e = getEngine();
    return { label: e.label, model: e.model, available: true };
  } catch (err) {
    return { label: "", model: configuredModel(), available: false, error: err.message };
  }
}
