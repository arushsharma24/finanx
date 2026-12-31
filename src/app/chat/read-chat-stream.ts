import type { ChatStreamEvent, ChatUpdate } from "@/lib/ai/chat-types";

export async function readChatStream(body: ReadableStream<Uint8Array>, update: (event: ChatUpdate) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new Error("Chat stream closed before the answer arrived.");
      const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as ChatStreamEvent;
        if (event.type === "result" || event.type === "error") return event;
        update(event);
      }
    }
  } finally {
    reader.releaseLock();
  }
}
