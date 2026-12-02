/**
 * An error the client is meant to see. `code` is a stable machine-readable key;
 * the client translates it (see client/src/locales). The server never sends display text.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  /** For validation errors: field name -> error code. */
  readonly fields?: Record<string, string>;

  constructor(status: number, code: string, fields?: Record<string, string>) {
    super(code);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}
