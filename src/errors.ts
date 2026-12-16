import { AxiError } from "axi-sdk-js";

export { AxiError, exitCodeForError } from "axi-sdk-js";

export type ErrorCode =
  | "CONFIG_ERROR"
  | "AUTH_REQUIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_REQUEST"
  | "RATE_LIMITED"
  | "SERVER_ERROR"
  | "TIMEOUT"
  | "CONNECTION_ERROR"
  | "VALIDATION_ERROR"
  | "UNKNOWN";

/** An error message must never carry the API token, even if Paperless echoed it. */
export function scrubCredentials(text: string, token?: string): string {
  if (!token) return text;
  return text.split(token).join("[REDACTED]");
}

/** Extract an actionable message from a Paperless error body. */
export function describeErrorBody(body: unknown): string {
  if (body === null || body === undefined) return "";
  if (typeof body === "string") return body.trim();
  if (Array.isArray(body)) {
    return body.map((part) => describeErrorBody(part)).filter(Boolean).join("; ");
  }
  if (typeof body === "object") {
    const record = body as Record<string, unknown>;
    if (typeof record.detail === "string") return record.detail;
    if (typeof record.error === "string") return record.error;
    const parts: string[] = [];
    for (const [key, value] of Object.entries(record)) {
      const message = describeErrorBody(value);
      if (!message) continue;
      parts.push(key === "non_field_errors" ? message : `${key}: ${message}`);
    }
    return parts.join("; ");
  }
  return String(body);
}

function truncate(text: string, limit: number): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}… (${text.length} chars total)`;
}

export function httpError(
  status: number,
  body: unknown,
  method: string,
  path: string,
  token?: string,
): AxiError {
  const detail = truncate(scrubCredentials(describeErrorBody(body), token), 500);
  const suffix = detail ? `: ${detail}` : "";

  if (status === 401) {
    return new AxiError(
      `Paperless rejected the API token (HTTP 401)${suffix}`,
      "AUTH_REQUIRED",
      [
        "Set PAPERLESS_API_KEY to a valid Paperless API token (created in Paperless under Settings → API Tokens)",
        "Check PAPERLESS_URL points at the right Paperless server",
      ],
    );
  }
  if (status === 403) {
    return new AxiError(
      `Permission denied by Paperless (HTTP 403)${suffix}`,
      "FORBIDDEN",
    );
  }
  if (status === 404) {
    return new AxiError(
      `Not found (HTTP 404 ${method} ${path})${suffix || ": no such resource"}`,
      "NOT_FOUND",
    );
  }
  if (status === 400 || status === 422) {
    return new AxiError(
      `Paperless rejected the request (HTTP ${status})${suffix}`,
      "INVALID_REQUEST",
    );
  }
  if (status === 429) {
    return new AxiError(
      `Rate limited by Paperless (HTTP 429)${suffix}`,
      "RATE_LIMITED",
      ["Retry shortly, or reduce request frequency"],
    );
  }
  if (status >= 500) {
    return new AxiError(
      `Paperless server error (HTTP ${status})${suffix}`,
      "SERVER_ERROR",
      ["Check the Paperless server logs; retry the command once"],
    );
  }
  return new AxiError(
    `Unexpected Paperless response (HTTP ${status})${suffix}`,
    "UNKNOWN",
  );
}

export function timeoutError(method: string, path: string, timeoutMs: number): AxiError {
  const seconds = Math.round(timeoutMs / 100) / 10;
  return new AxiError(
    `Paperless did not respond within ${seconds}s (${method} ${path})`,
    "TIMEOUT",
    ["Check that the Paperless server is healthy, or raise PAPERLESS_TIMEOUT_MS"],
  );
}

export function connectionError(error: unknown, token?: string): AxiError {
  const causeOf = (e: unknown): string | undefined => {
    if (typeof e === "object" && e !== null && "cause" in e) {
      const cause = (e as { cause: unknown }).cause;
      if (cause instanceof Error && cause.message) return cause.message;
      if (typeof cause === "string" && cause) return cause;
    }
    return undefined;
  };
  const message = error instanceof Error ? error.message : String(error);
  const cause = causeOf(error) ?? message;
  const detail = cause === message ? message : `${message} (${cause})`;
  return new AxiError(
    scrubCredentials(`Could not reach Paperless: ${detail}`, token),
    "CONNECTION_ERROR",
    [
      "Check PAPERLESS_URL points at a running Paperless server",
      "Check network access to the Paperless host",
    ],
  );
}
