import { GoogleGenAI } from "@google/genai";
import * as z from "zod";

export const name = "gemini";
export const label = "Gemini (free tier)";
export const defaultModel = "gemini-flash-latest";
export const available = () => Boolean(process.env.GEMINI_API_KEY);
// The free tier has low tokens-per-minute limits, so read sections one at a time.
export const parallelReads = false;

let ai;
// Tests swap in a fake client.
export function setClient(c) {
  ai = c;
}

// One call on exactly the model given. If it is overloaded (503), rate-limited (429) or
// unavailable, the run stops with an error; no backup model is ever called.
export async function callStructured({ model, system, user, schema }) {
  ai ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const { $schema, ...jsonSchema } = z.toJSONSchema(schema);

  let response;
  try {
    response = await ai.models.generateContent({
      model,
      contents: user,
      config: {
        systemInstruction: system,
        responseMimeType: "application/json",
        responseJsonSchema: jsonSchema,
        temperature: 0.2,
      },
    });
  } catch (err) {
    const why = err?.status === 503 ? "model overloaded" : err?.status === 429 ? "rate limited" : err?.status ?? err?.message;
    throw new Error(`${model} call failed (${why}). No other model was tried — retry this title.`);
  }

  const finish = response.candidates?.[0]?.finishReason;
  if (!response.text) {
    throw new Error(
      `Gemini returned no text (finish reason: ${finish ?? response.promptFeedback?.blockReason ?? "unknown"}).`,
    );
  }
  if (finish === "MAX_TOKENS") {
    throw new Error("Gemini output was cut off (MAX_TOKENS). Try supplying fewer chapters.");
  }
  const meta = response.usageMetadata ?? {};
  return {
    data: schema.parse(JSON.parse(response.text)),
    usage: { model: response.modelVersion || model, input_tokens: meta.promptTokenCount, output_tokens: meta.candidatesTokenCount },
  };
}
