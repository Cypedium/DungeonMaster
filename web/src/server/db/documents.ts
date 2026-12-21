import { MongoServerError } from 'mongodb';

// Mapping between domain records (`id`) and MongoDB documents (`_id`).
// Domain ids are UUID strings and are used as `_id` directly.

export type Doc<T extends { id: string }> = Omit<T, 'id'> & { _id: string };

const DUPLICATE_KEY = 11000;

/**
 * Rejects field names MongoDB would treat as operators or paths (`$...`, `a.b`).
 * Request bodies are already restricted by the strict Zod schemas; this is a second line of
 * defence for anything else that ends up in a document (e.g. adapter-specific `aiMeta`).
 */
export function assertSafeKeys(value: unknown, path = ''): void {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertSafeKeys(entry, `${path}[${index}]`));
    return;
  }
  if (value === null || typeof value !== 'object') return;
  for (const [key, entry] of Object.entries(value)) {
    if (key.startsWith('$') || key.includes('.') || key.includes('\0')) {
      throw new UnsafeDocumentError(`Unsafe field name at ${path || '<root>'}`);
    }
    assertSafeKeys(entry, path ? `${path}.${key}` : key);
  }
}

export class UnsafeDocumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeDocumentError';
  }
}

export function toDoc<T extends { id: string }>(record: T): Doc<T> {
  assertSafeKeys(record);
  const { id, ...rest } = record;
  return { _id: id, ...rest };
}

/** Maps a document back to a record. `storageFields` are bookkeeping fields that are not part of the record. */
export function fromDoc<T extends { id: string }>(doc: Doc<T>, storageFields: readonly string[] = []): T {
  const { _id, ...rest } = doc as Doc<T> & Record<string, unknown>;
  for (const field of storageFields) delete rest[field];
  return { id: _id, ...rest } as unknown as T;
}

export const isDuplicateKeyError = (error: unknown): boolean =>
  error instanceof MongoServerError && error.code === DUPLICATE_KEY;
