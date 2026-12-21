// A single-worker FIFO queue: AI calls run one at a time (technical-description.md §6.8), outside
// any request. A failing task is logged and does not stop the tasks behind it.

export interface SerialQueue {
  add(task: () => Promise<void>): void;
  /** Resolves when every task added so far has finished (tests, shutdown). */
  idle(): Promise<void>;
  readonly size: number;
}

export function createSerialQueue(label = 'queue'): SerialQueue {
  let tail: Promise<void> = Promise.resolve();
  let size = 0;

  return {
    add(task) {
      size += 1;
      tail = tail
        .then(task)
        .catch((error: unknown) => {
          const { name, message } = error instanceof Error ? error : { name: 'Error', message: String(error) };
          console.error(`[${label}] task failed: ${name}: ${message}`);
        })
        .finally(() => {
          size -= 1;
        });
    },
    idle: () => tail,
    get size() {
      return size;
    },
  };
}
