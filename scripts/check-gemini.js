// Run before the demo: `npm run check-gemini`
// Confirms the key works, lists the Flash models it can use, and sends a tiny test request.
import { GoogleGenAI } from "@google/genai";
import { configuredModel } from "../lib/providers/index.js";
const model = configuredModel()?.startsWith("gemini-") ? configuredModel() : "gemini-flash-latest";

if (!process.env.GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY is not set. Add it to .env (free key: https://aistudio.google.com/apikey)");
  process.exit(1);
}
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const names = [];
for await (const m of await ai.models.list()) {
  if (m.name?.includes("flash") && m.supportedActions?.includes("generateContent")) names.push(m.name.replace("models/", ""));
}
console.log("Flash models available to this key:\n  " + names.join("\n  "));

const res = await ai.models.generateContent({ model, contents: "Reply with exactly: ready" });
console.log(`\nTest call to ${model}: ${res.text?.trim()}`);
console.log("✓ Gemini is working. Run `npm start`.");
