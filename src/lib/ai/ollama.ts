import { z } from "zod";

import type { ChatModelStats } from "./chat-types";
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

async function localModelInfo(model: string, signal: AbortSignal) {
  const info = modelInfo.safeParse(await request("/show", signal, { model }));
  if (!info.success || info.data.remote_host || info.data.remote_model || !info.data.capabilities.includes("completion")) return null;
  return info.data;
}

export async function localArchitecture(model: string, signal: AbortSignal) {
  return (await localModelInfo(model, signal))?.model_info["general.architecture"] ?? null;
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

const toolCall = z.object({
  id: z.string().optional(),
  function: z.object({ index: z.number().optional(), name: z.string(), arguments: z.record(z.unknown()) })
});

const conversationResponse = z.object({
  done: z.literal(true),
  done_reason: z.string().optional(),
  load_duration: z.number().nonnegative().optional(),
  prompt_eval_count: z.number().int().nonnegative().optional(),
  prompt_eval_duration: z.number().nonnegative().optional(),
  eval_count: z.number().int().nonnegative().optional(),
  eval_duration: z.number().nonnegative().optional(),
  message: z.object({ role: z.literal("assistant"), content: z.string(), tool_calls: z.array(toolCall).optional() })
});

export type OllamaMessage =
  | { role: "system" | "user"; content: string }
  | { role: "tool"; content: string; tool_name: string }
  | z.infer<typeof conversationResponse>["message"];

export async function openLocalConversation(model: string, signal: AbortSignal) {
  if (!(await localModels(signal)).some(item => item.name === model)) return null;
  const info = await localModelInfo(model, signal);
  if (!info?.capabilities.includes("tools")) return null;

  return async (messages: OllamaMessage[], tools?: object[]) => {
    const result = conversationResponse.parse(await request("/chat", signal, {
      model, messages, tools,
      stream: false, think: false, keep_alive: "2m",
      options: { temperature: 0, num_ctx: 4096, num_predict: 420 }
    }));
    const stats: ChatModelStats = {
      loadMs: result.load_duration === undefined ? undefined : result.load_duration / 1e6,
      inputTokens: result.prompt_eval_count,
      outputTokens: result.eval_count,
      promptMs: result.prompt_eval_duration === undefined ? undefined : result.prompt_eval_duration / 1e6,
      generationMs: result.eval_duration === undefined ? undefined : result.eval_duration / 1e6,
      tokensPerSecond: result.eval_duration && result.eval_count !== undefined
        ? result.eval_count * 1e9 / result.eval_duration : undefined
    };
    return { message: result.message, truncated: result.done_reason === "length", stats };
  };
}
