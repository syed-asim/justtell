/** A refusal the app can explain. Its code is all that is sent. */
export class Refused extends Error {
  status: number;
  code: string;
  details: Record<string, unknown>;
  constructor(code: string, status = 400, details: Record<string, unknown> = {}) { super(code); this.code = code; this.status = status; this.details = details; }
}
