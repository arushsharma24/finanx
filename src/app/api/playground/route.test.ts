import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkOutput, maxPromptBytes, samples } from "@/lib/ai/playground";

import { GET, POST, PUT } from "./route";

const url = "http://localhost:3000/api/playground";
const model = { name: "small:4b", size: 1234, capabilities: ["completion"] };
const info = { model_info: { "general.architecture": "gemma3" }, capabilities: ["completion"] };
const input = { model: model.name, prompt: "Synthetic example", json: true };
const fetchMock = vi.fn<typeof fetch>();

function post(body: object, origin = "http://localhost:3000") {
  return POST(new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", host: "localhost:3000", origin },
    body: JSON.stringify(body)
  }));
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe("playground", () => {
  it("lists local text models smallest first and excludes cloud and image entries", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ models: [
      { ...model, name: "big", size: 4567 },
      { ...model, name: "alias", remote_model: "remote" },
      { ...model, name: "remote:cloud" },
      { ...model, name: "image", capabilities: ["image"] },
      model
    ] }));
    const result = await GET(new NextRequest(url));
    expect(await result.json()).toEqual({ profiles: { fast: "qwen3.5:4b", deep: "qwen3.5:9b" }, models: [{ name: "small:4b", bytes: 1234 }, { name: "big", bytes: 4567 }] });
  });

  it("prefers installed Gemma for Deep while honoring a saved profile", async () => {
    const list = { models: [model, { ...model, name: "gemma4:12b" }] };
    fetchMock.mockResolvedValueOnce(Response.json(list)).mockResolvedValueOnce(Response.json(list));
    const automatic = await GET(new NextRequest(url));
    expect(await automatic.json()).toMatchObject({ profiles: { fast: "qwen3.5:4b", deep: "gemma4:12b" } });

    const saved = { fast: "small:4b", deep: "qwen3.5:9b" };
    const request = new NextRequest(url, { headers: { cookie: "finanx-models=" + encodeURIComponent(JSON.stringify(saved)) } });
    expect(await (await GET(request)).json()).toMatchObject({ profiles: saved });
  });

  it("reports an offline server without exposing internal errors", async () => {
    fetchMock.mockRejectedValueOnce(new Error("internal details"));
    const result = await GET(new NextRequest(url));
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain("internal details");
  });

  it("rejects blank, oversized, cross-origin and misconfigured requests before inference", async () => {
    expect((await post({ ...input, prompt: "  " })).status).toBe(400);
    expect((await post({ ...input, prompt: "₹".repeat(maxPromptBytes / 2) })).status).toBe(400);
    expect((await post(input, "https://example.org")).status).toBe(403);
    expect((await post({ ...input, endpoint: "https://example.org" })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not forward prompts to an unlisted model or a local alias of a remote model", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ models: [model] }));
    expect((await post({ ...input, model: "missing" })).status).toBe(400);
    fetchMock.mockResolvedValueOnce(Response.json({ models: [model] }))
      .mockResolvedValueOnce(Response.json({ ...info, remote_host: "https://example.org" }));
    expect((await post(input)).status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain(input.prompt);
  });

  it.each([true, false])("sends just the current prompt and reports generation metrics (JSON %s)", async (json) => {
    fetchMock.mockResolvedValueOnce(Response.json({ models: [model] }))
      .mockResolvedValueOnce(Response.json(info))
      .mockResolvedValueOnce(Response.json({
        done: true, done_reason: "length", message: { content: "partial" },
        total_duration: 1e9, load_duration: 2e8, eval_duration: 5e8, prompt_eval_count: 12, eval_count: 10
      }))
      .mockResolvedValueOnce(Response.json({ models: [{ name: model.name, size: 500 }] }));
    const result = await post({ ...input, json });
    expect(await result.json()).toEqual({
      content: "partial", truncated: true, totalMs: 1000, loadMs: 200, inputTokens: 12, outputTokens: 10,
      tokensPerSecond: 20, loadedBytes: 500
    });
    for (const [target, options] of fetchMock.mock.calls) {
      expect(target).toMatch(/^http:\/\/127\.0\.0\.1:11434\/api\//);
      expect(options?.redirect).toBe("error");
    }
    const body = JSON.parse(String(fetchMock.mock.calls[2][1]?.body));
    expect(body.messages).toEqual([{ role: "user", content: input.prompt }]);
    expect(body.format).toBe(json ? "json" : undefined);
  });

  it("separates valid JSON from correct fields and preserves malformed output", () => {
    const { expected } = samples.find(({ title }) => title === "Map statement columns")!;
    expect(checkOutput(JSON.stringify(expected), expected).matches).toBe(true);
    expect(checkOutput(JSON.stringify({ ...expected, date: "02/11/26" }), expected)).toMatchObject({ valid: true, matches: false });
    expect(checkOutput("{", expected)).toEqual({ valid: false, matches: false, formatted: "{" });
  });
});

describe("model profiles", () => {
  function put(body: object) {
    return PUT(new NextRequest(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json", host: "localhost:3000", origin: "http://localhost:3000" },
      body: JSON.stringify(body)
    }));
  }

  it("persists validated choices in this browser and routes a request to its deep model", async () => {
    const profiles = { fast: model.name, deep: "larger:8b" };
    const tags = { models: [model, { ...model, name: profiles.deep }] };
    fetchMock.mockResolvedValueOnce(Response.json(tags))
      .mockResolvedValueOnce(Response.json(info)).mockResolvedValueOnce(Response.json(info));
    const saved = await put(profiles);
    const cookie = saved.headers.get("set-cookie")!;
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toMatch(/SameSite=strict/i);
    const headers = { cookie: cookie.split(";")[0], "Content-Type": "application/json" };
    fetchMock.mockResolvedValueOnce(Response.json(tags));
    expect(await (await GET(new NextRequest(url, { headers }))).json()).toMatchObject({ profiles });

    fetchMock.mockResolvedValueOnce(Response.json(tags)).mockResolvedValueOnce(Response.json(info))
      .mockResolvedValueOnce(Response.json({
        done: true, done_reason: "stop", message: { content: "{" },
        total_duration: 10, load_duration: 1, prompt_eval_count: 1, eval_count: 2, eval_duration: 1
      })).mockResolvedValueOnce(Response.json({ models: [] }));
    const result = await POST(new NextRequest(url, {
      method: "POST", headers, body: JSON.stringify({ profile: "deep", prompt: "hello", json: true })
    }));
    expect(await result.json()).toMatchObject({ content: "{" });
    const chat = fetchMock.mock.calls.find(([target]) => String(target).endsWith("/chat"));
    expect(JSON.parse(String(chat?.[1]?.body)).model).toBe(profiles.deep);
  });

  it("does not save unknown, unavailable or remote profiles", async () => {
    expect((await put({ fast: model.name })).status).toBe(400);
    expect((await post({ ...input, profile: "fast" })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(Response.json({ models: [] }));
    expect((await put({ fast: "missing", deep: model.name })).status).toBe(400);
    fetchMock.mockResolvedValueOnce(Response.json({ models: [model] }))
      .mockResolvedValueOnce(Response.json({ ...info, remote_model: "cloud" }));
    const rejected = await put({ fast: model.name, deep: model.name });
    expect(rejected.status).toBe(400);
    expect(rejected.headers.has("set-cookie")).toBe(false);
  });
});
