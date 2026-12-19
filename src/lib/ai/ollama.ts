import { z } from "zod";

import { contextTokens, outputTokens, type Completion, type LocalModel, type Prompt } from "./playground";

const endpoint = "http://127.0.0.1:11434/api";

// Keep the destination fixed even if Ollama is configured with a different host.
async function request(path: string, signal: AbortSignal, body?: object) {
  const response = await fetch(endpoint + path, {
    signal,
    cache: "no-store",
    redirect: "error",
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    })
  });
  if (!response.ok) throw new Error("Ollama request failed");
  return response.json();
}

const modelEntry = z.object({
  name: z.string(),
  size: z.number(),
  capabilities: z.array(z.string()).optional(),
  remote_model: z.string().optional(),
  remote_host: z.string().optional()
});

const tags = z.object({ models: z.array(modelEntry) });

export async function localModels(signal: AbortSignal): Promise<LocalModel[]> {
  const { models } = tags.parse(await request("/tags", signal));
  return models
    .filter((model) => model.size > 0 && !model.remote_model && !model.remote_host
      && !/cloud|@/i.test(model.name) && model.capabilities?.includes("completion"))
    .map(({ name, size }) => ({ name, bytes: size }))
    .sort((a, b) => a.bytes - b.bytes);
}

const modelInfo = z.object({
  remote_model: z.string().optional(),
  remote_host: z.string().optional(),
  model_info: z.object({ "general.architecture": z.string().min(1) }),
  capabilities: z.array(z.string())
});

const chatResponse = z.object({
  done: z.literal(true),
  done_reason: z.string().optional(),
  message: z.object({ content: z.string() }),
  total_duration: z.number(),
  load_duration: z.number(),
  prompt_eval_count: z.number(),
  eval_count: z.number(),
  eval_duration: z.number()
});

async function loadedBytes(name: string, signal: AbortSignal) {
  try {
    const running = tags.parse(await request("/ps", AbortSignal.any([signal, AbortSignal.timeout(1500)])));
    return running.models.find((item) => item.name === name)?.size ?? null;
  } catch {
    // Memory reporting is optional. Preserve the answer if the model was evicted.
    return null;
  }
}

export async function localArchitecture(model: string, signal: AbortSignal) {
  const info = modelInfo.safeParse(await request("/show", signal, { model }));
  if (!info.success || info.data.remote_host || info.data.remote_model || !info.data.capabilities.includes("completion")) return null;
  return info.data.model_info["general.architecture"];
}

export async function complete({ model, prompt, json }: Prompt & { model: string }, signal: AbortSignal): Promise<Completion | null> {
  // Recheck the installed model before sending any user text. A local Ollama
  // server can also have entries that point to remote inference.
  const installed = await localModels(signal);
  if (!installed.some((item) => item.name === model)) return null;
  const architecture = await localArchitecture(model, signal);
  if (!architecture) return null;

  const result = chatResponse.parse(await request("/chat", signal, {
    model,
    messages: [{ role: "user", content: prompt }],
    stream: false,
    ...(json && { format: "json" }),
    think: architecture === "gptoss" ? "low" : false,
    options: { temperature: 0, num_ctx: contextTokens, num_predict: outputTokens },
    keep_alive: "2m"
  }));

  return {
    content: result.message.content,
    truncated: result.done_reason === "length",
    totalMs: result.total_duration / 1e6,
    loadMs: result.load_duration / 1e6,
    inputTokens: result.prompt_eval_count,
    outputTokens: result.eval_count,
    tokensPerSecond: result.eval_duration > 0 ? result.eval_count * 1e9 / result.eval_duration : null,
    loadedBytes: await loadedBytes(model, signal)
  };
}
