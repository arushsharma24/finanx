import { localModels } from "./ollama";
import { defaultProfiles, readProfiles, savedProfiles } from "./profiles";

export async function availableProfiles(value?: string, signal?: AbortSignal) {
  const saved = savedProfiles(value);
  if (saved) return saved;

  try {
    const timeout = AbortSignal.timeout(1500);
    const models = await localModels(signal ? AbortSignal.any([signal, timeout]) : timeout);
    return readProfiles(undefined, models);
  } catch {
    return defaultProfiles;
  }
}
