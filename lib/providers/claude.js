import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

export const name = "claude";
export const label = "Claude (paid API)";
export const defaultModel = "claude-opus-5-5";
export const available = () => Boolean(process.env.ANTHROPIC_API_KEY);
export const parallelReads = true;

let client;
// Tests swap in a fake client.
export function setClient(c) {
  client = c;
}

// One structured-output call on exactly the model given. Streaming avoids HTTP timeouts
// on long novels. No fallback to another model: any failure stops the run.
export async function callStructured({ model, system, user, schema, effort }) {
  client ??= new Anthropic();
  let msg;
  try {
    const stream = client.messages.stream({
      model,
      max_tokens: 64000,
      thinking: { type: "adaptive" },
      output_config: { effort, format: zodOutputFormat(schema) },
      system,
      messages: [{ role: "user", content: user }],
    });
    msg = await stream.finalMessage();
  } catch (err) {
    throw new Error(`${model} call failed (${err.status ?? err.message}). No other model was tried — retry this title.`);
  }

  if (msg.stop_reason === "refusal") {
    throw new Error(
      `Model declined to analyse this text (${msg.stop_details?.category ?? "unspecified"}).`,
    );
  }
  if (msg.stop_reason === "max_tokens") {
    throw new Error("Model output was cut off (max_tokens). Try supplying fewer chapters.");
  }
  const text = msg.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  return {
    data: schema.parse(JSON.parse(text)),
    usage: { model: msg.model, input_tokens: msg.usage.input_tokens, output_tokens: msg.usage.output_tokens },
  };
}
