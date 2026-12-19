import type { NextRequest } from "next/server";

import { InvalidOutputError } from "./inference";
import { QueueFullError } from "./queue";

export function error(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export function checkRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== request.headers.get("host"))) return error("Invalid origin.", 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return error("Expected JSON.", 415);
}

export function inferenceError(request: Request, cause: unknown) {
  if (cause instanceof InvalidOutputError) return error("The model returned an invalid suggestion. Review manually or retry.", 422);
  if (cause instanceof QueueFullError) return error("The local inference queue is full. Try again after a run finishes.", 429);
  if (request.signal.aborted) return error("Run cancelled.", 499);
  if (cause instanceof Error && cause.name === "TimeoutError") return error("The run exceeded two minutes including queue time. Try again or use a smaller model.", 504);
  return error("Inference failed. Check that Ollama is running and the model fits in memory.", 502);
}
