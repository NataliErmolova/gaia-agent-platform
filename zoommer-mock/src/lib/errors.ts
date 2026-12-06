// One error shape for every route: Zoommer's BaseResponseModel plus a machine-readable `error` code
// (and optional extra fields such as `sku`) that API clients can branch on.

export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export function errorBody(statusCode: number, code: string, message: string, extra: Record<string, unknown> = {}) {
  return {
    httpStatusCode: statusCode,
    success: false,
    userMessage: message,
    developerMessage: code,
    errors: [message],
    error: code,
    ...extra,
  };
}

export const notFound = (what: string, extra: Record<string, unknown> = {}) =>
  new ApiError(404, "NOT_FOUND", `${what} not found`, extra);
