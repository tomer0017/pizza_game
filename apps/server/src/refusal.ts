import type { ErrorCode } from '@dough/shared';

/** A request that is understood but not granted. The code is explained to the player in their own language. */
export class Refusal extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.name = 'Refusal';
    this.code = code;
  }
}
