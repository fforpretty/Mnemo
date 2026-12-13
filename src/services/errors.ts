export class AppError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
  }
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (typeof error === "string") {
    return new AppError("INVOKE_FAILED", error);
  }

  if (typeof error === "object" && error !== null) {
    const record = error as { code?: unknown; message?: unknown };
    const message =
      typeof record.message === "string" ? record.message : JSON.stringify(error);
    const code = typeof record.code === "string" ? record.code : "INVOKE_FAILED";
    return new AppError(code, message);
  }

  return new AppError("INVOKE_FAILED", "Unknown error");
}

/** True only for explicit NOT_FOUND — never for DATABASE / IO / INVOKE_FAILED etc. */
export function isProjectNotFoundError(error: unknown): boolean {
  return toAppError(error).code === "NOT_FOUND";
}
