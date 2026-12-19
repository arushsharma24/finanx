export class QueueFullError extends Error {}

type Entry = { start: () => void };

// The local runtime shares one GPU across model sizes. A cancelled waiter
// releases its slot immediately, while an active call must finish unwinding.
export class InferenceQueue {
  private active = false;
  private waiting = new Set<Entry>();

  constructor(private readonly maxWaiting = 8) {}

  async run<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    if (this.active) {
      if (this.waiting.size >= this.maxWaiting) throw new QueueFullError();
      await new Promise<void>((resolve, reject) => {
        const entry = {
          start() {
            signal.removeEventListener("abort", cancel);
            resolve();
          }
        };
        const cancel = () => {
          this.waiting.delete(entry);
          reject(signal.reason);
        };
        signal.addEventListener("abort", cancel, { once: true });
        this.waiting.add(entry);
      });
    }
    this.active = true;
    try {
      signal.throwIfAborted();
      const result = await task();
      signal.throwIfAborted();
      return result;
    } finally {
      const next = this.waiting.values().next().value;
      if (next) {
        this.waiting.delete(next);
        next.start();
      } else {
        this.active = false;
      }
    }
  }
}
