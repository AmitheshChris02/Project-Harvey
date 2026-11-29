export type FieldIssue = { field: string; code: string };

/** Domain error carrying a stable code and the HTTP status it maps to. */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message?: string,
    public readonly details: { fieldIssues?: FieldIssue[]; existingUrl?: string; [key: string]: unknown } = {},
  ) {
    super(message ?? code);
    this.name = 'AppError';
  }
}

export const badRequest = (code: string, message?: string, fieldIssues?: FieldIssue[]) =>
  new AppError(code, 400, message, { fieldIssues });
export const forbidden = (code = 'FORBIDDEN', message?: string) => new AppError(code, 403, message);
export const notFound = (code = 'NOT_FOUND', message?: string) => new AppError(code, 404, message);
export const conflict = (code: string, message?: string, details: AppError['details'] = {}) =>
  new AppError(code, 409, message, details);
export const unprocessable = (code: string, message?: string, fieldIssues?: FieldIssue[]) =>
  new AppError(code, 422, message, { fieldIssues });
export const unavailable = (code = 'SERVICE_UNAVAILABLE', message?: string) => new AppError(code, 503, message);
