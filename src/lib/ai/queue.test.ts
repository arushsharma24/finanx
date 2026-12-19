import { expect, it } from "vitest";

import { InferenceQueue, QueueFullError } from "./queue";

it("bounds waiting work, drops cancelled entries, and preserves FIFO order", async () => {
  const queue = new InferenceQueue(2);
  const signal = new AbortController().signal;
  const cancelled = new AbortController();
  const events: string[] = [];
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  const running = queue.run(signal, async () => {
    events.push("first");
    await hold;
    events.push("released");
  });
  const queued = queue.run(cancelled.signal, async () => events.push("cancelled"));
  const next = queue.run(signal, async () => events.push("second"));
  await expect(queue.run(signal, async () => events.push("over capacity"))).rejects.toBeInstanceOf(QueueFullError);
  cancelled.abort();
  await expect(queued).rejects.toMatchObject({ name: "AbortError" });
  const last = queue.run(signal, async () => events.push("last"));
  expect(events).toEqual(["first"]);
  release();
  await Promise.all([running, next, last]);
  expect(events).toEqual(["first", "released", "second", "last"]);
});

it("releases the slot when the active task is aborted or fails", async () => {
  const queue = new InferenceQueue();
  const active = new AbortController();
  const signal = new AbortController().signal;
  const running = queue.run(active.signal, async () => {
    active.abort();
    return "discard";
  });
  const failure = queue.run(signal, async () => { throw new Error("offline"); });
  const after = queue.run(signal, async () => "done");
  await expect(running).rejects.toMatchObject({ name: "AbortError" });
  await expect(failure).rejects.toThrow("offline");
  await expect(after).resolves.toBe("done");
});
