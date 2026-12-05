export class IdempotencyConflictError extends Error {
  constructor() {
    super("This idempotency key was already used with a different request.");
    this.name = "IdempotencyConflictError";
  }
}

export function parseIdempotencyKey(value: string | null) {
  const key = value?.trim();
  return key && /^[A-Za-z0-9._:-]{1,128}$/.test(key) ? key : undefined;
}
