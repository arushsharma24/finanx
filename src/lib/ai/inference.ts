import { z } from "zod";

import { complete } from "./ollama";
import { maxPromptBytes } from "./playground";
import { defaultProfiles, modelName, modelProfiles, type ModelProfiles } from "./profiles";
import { InferenceQueue } from "./queue";

const runtime = globalThis as typeof globalThis & { finanxInference?: InferenceQueue };
const queue = runtime.finanxInference ??= new InferenceQueue();

const prompt = z.string().refine((text) => text.trim() && Buffer.byteLength(text) <= maxPromptBytes);
const common = { prompt, json: z.boolean() };
export const inferenceInput = z.union([
  z.object({ ...common, model: modelName }).strict(),
  z.object({ ...common, profile: modelProfiles.keyof() }).strict()
]);

// The playground may select an explicit installed model. Other features can
// request a profile without knowing Ollama's model names or transport.
export function runLocal(input: z.infer<typeof inferenceInput>, profiles: ModelProfiles = defaultProfiles, signal?: AbortSignal) {
  const request = inferenceInput.parse(input);
  const model = "profile" in request ? profiles[request.profile] : request.model;
  return runLocalInference(signal, combined => complete({ model, prompt: request.prompt, json: request.json }, combined));
}

export function runLocalInference<T>(signal: AbortSignal | undefined, task: (signal: AbortSignal) => Promise<T>) {
  const deadline = AbortSignal.timeout(120_000);
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
  return queue.run(combined, () => task(combined));
}

export class InvalidOutputError extends Error {}

// Reject untrusted or partial output before it can become a suggestion.
// Raw generations remain available to the playground through runLocal.
export async function runStructured<T extends z.ZodTypeAny>(
  input: { profile: keyof ModelProfiles; prompt: string; schema: T },
  profiles: ModelProfiles = defaultProfiles,
  signal?: AbortSignal
): Promise<z.output<T>> {
  const result = await runLocal({ profile: input.profile, prompt: input.prompt, json: true }, profiles, signal);
  if (!result) throw new Error("The selected local model is unavailable.");
  if (result.truncated) throw new InvalidOutputError("Model output was truncated.");
  let value: unknown;
  try {
    value = JSON.parse(result.content);
  } catch {
    throw new InvalidOutputError("Model output was not JSON.");
  }
  const parsed = input.schema.safeParse(value);
  if (!parsed.success) throw new InvalidOutputError("Model output did not match the required fields.");
  return parsed.data;
}
