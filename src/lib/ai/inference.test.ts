import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { InvalidOutputError, runStructured } from "./inference";
import { complete } from "./ollama";

vi.mock("./ollama", () => ({ complete: vi.fn() }));

const task = {
  profile: "deep" as const, prompt: "Choose a label",
  schema: z.object({ answer: z.enum(["rent", "review"]) }).strict()
};

function answer(content: string, truncated = false) {
  vi.mocked(complete).mockResolvedValueOnce({
    content, truncated, loadMs: 1, totalMs: 2, inputTokens: 1, outputTokens: 1, loadedBytes: null, tokensPerSecond: null
  });
}

describe("structured local tasks", () => {
  it("runs the selected profile and returns validated data only", async () => {
    answer('{"answer":"rent"}');
    await expect(runStructured(task, { fast: "a", deep: "b" })).resolves.toEqual({ answer: "rent" });
    expect(complete).toHaveBeenCalledWith({ model: "b", prompt: task.prompt, json: true }, expect.any(AbortSignal));
  });

  it.each(["{", '{"answer":"bad"}', '{"answer":"rent","extra":42}'])("rejects invalid output %s", async (content) => {
    answer(content);
    await expect(runStructured(task)).rejects.toBeInstanceOf(InvalidOutputError);
  });

  it("rejects even valid JSON when the generation was truncated", async () => {
    answer('{"answer":"rent"}', true);
    await expect(runStructured(task)).rejects.toBeInstanceOf(InvalidOutputError);
  });
});
