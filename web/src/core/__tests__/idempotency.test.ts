import { checkIdempotency, idempotencyFingerprint, stableStringify } from '../idempotency';

describe('idempotency', () => {
  it('fingerprints payloads independent of key order and undefined fields', () => {
    expect(stableStringify({ b: 1, a: [1, { d: 2, c: undefined }] })).toBe('{"a":[1,{"d":2}],"b":1}');
    expect(idempotencyFingerprint({ x: 1, y: 2 })).toBe(idempotencyFingerprint({ y: 2, x: 1 }));
    expect(stableStringify(undefined)).toBe('null');
  });

  it('distinguishes new requests, replays and conflicts', () => {
    const fingerprint = idempotencyFingerprint({ choiceId: 'talk' });
    expect(checkIdempotency(undefined, fingerprint)).toBe('NEW');
    expect(checkIdempotency(fingerprint, fingerprint)).toBe('REPLAY');
    expect(() => checkIdempotency(fingerprint, idempotencyFingerprint({ choiceId: 'paddle' }))).toThrow(
      expect.objectContaining({ code: 'IDEMPOTENCY_CONFLICT', status: 409 }),
    );
  });
});
