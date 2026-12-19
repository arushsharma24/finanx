import { z } from "zod";

export const profileCookie = "finanx-models";
export const modelName = z.string().min(1).max(256);
export const modelProfiles = z.object({ fast: modelName, deep: modelName }).strict();
export type ModelProfiles = z.infer<typeof modelProfiles>;
export const defaultProfiles: ModelProfiles = { fast: "qwen3.5:4b", deep: "qwen3.5:9b" };

export const preferredDeepModel = "gemma4:12b";

export function savedProfiles(value?: string): ModelProfiles | undefined {
  if (!value) return;
  try {
    return modelProfiles.parse(JSON.parse(value));
  } catch {
    return;
  }
}

export function readProfiles(value?: string, models: { name: string }[] = []): ModelProfiles {
  return savedProfiles(value) ?? (models.some(model => model.name === preferredDeepModel)
    ? { ...defaultProfiles, deep: preferredDeepModel } : defaultProfiles);
}
