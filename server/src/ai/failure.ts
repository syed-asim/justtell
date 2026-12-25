/** Why a model gave no answer: a short word for the log, never the message or the key. */
export class AiFailure extends Error {
  reason: string;
  constructor(reason: string) { super(reason); this.reason = reason; }
}
