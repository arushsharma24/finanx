import { chatInput, chatStreamType, type ChatInput, type ChatProgress, type ChatStreamEvent } from "@/lib/ai/chat-types";
import { checkRequest, error, inferenceError } from "@/lib/ai/http";
import { InvalidOutputError } from "@/lib/ai/inference";
import { ledgerChat } from "@/lib/ai/ledger-chat";
import { resolveImportMonth } from "@/lib/finance/import-coverage";

async function run(request: Request, input: ChatInput, current: string, signal: AbortSignal, report?: (event: ChatProgress) => void) {
  try {
    return await ledgerChat(input, current, signal, report)
      ?? error("Gemma 4 12B is unavailable. Install gemma4:12b in Ollama and try again.", 503);
  } catch (cause) {
    if (cause instanceof InvalidOutputError) return error("Gemma could not read that request. Try a more specific question.", 422);
    return inferenceError(request, cause);
  }
}

function streamChat(request: Request, input: ChatInput, current: string) {
  const encoder = new TextEncoder();
  const client = new AbortController();
  const signal = AbortSignal.any([request.signal, client.signal]);
  const startTime = performance.now();
  const elapsed = () => Math.round(performance.now() - startTime);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      function send(event: ChatStreamEvent) {
        if (!signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      }
      async function produce() {
        try {
          const result = await run(request, input, current, signal, event => send({ ...event, elapsedMs: elapsed() }));
          if (result instanceof Response) {
            const { error: message } = await result.json() as { error: string };
            send({ type: "error", message, elapsedMs: elapsed() });
          } else {
            send({ type: "result", reply: result, elapsedMs: elapsed() });
          }
        } catch {
          send({ type: "error", message: "Finanx could not complete the request. Try again.", elapsedMs: elapsed() });
        } finally {
          if (!client.signal.aborted) controller.close();
        }
      }
      void produce();
    },
    cancel() {
      client.abort();
    }
  });
  return new Response(stream, {
    headers: { "Content-Type": chatStreamType, "Cache-Control": "no-store, no-transform" }
  });
}

export async function POST(request: Request) {
  const rejected = checkRequest(request);
  if (rejected) return rejected;
  const input = chatInput.safeParse(await request.json().catch(() => null));
  const { current } = resolveImportMonth();
  if (!input.success || input.data.scope.month > current) return error("Choose a valid period and enter a question.", 400);
  if (request.headers.get("accept")?.includes(chatStreamType)) return streamChat(request, input.data, current);
  const result = await run(request, input.data, current, request.signal);
  return result instanceof Response ? result : Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
