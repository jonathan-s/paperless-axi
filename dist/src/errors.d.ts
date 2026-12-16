import { AxiError } from "axi-sdk-js";
export { AxiError, exitCodeForError } from "axi-sdk-js";
export type ErrorCode = "CONFIG_ERROR" | "AUTH_REQUIRED" | "FORBIDDEN" | "NOT_FOUND" | "INVALID_REQUEST" | "RATE_LIMITED" | "SERVER_ERROR" | "TIMEOUT" | "CONNECTION_ERROR" | "VALIDATION_ERROR" | "UNKNOWN";
/** An error message must never carry the API token, even if Paperless echoed it. */
export declare function scrubCredentials(text: string, token?: string): string;
/** Extract an actionable message from a Paperless error body. */
export declare function describeErrorBody(body: unknown): string;
export declare function httpError(status: number, body: unknown, method: string, path: string, token?: string): AxiError;
export declare function timeoutError(method: string, path: string, timeoutMs: number): AxiError;
export declare function connectionError(error: unknown, token?: string): AxiError;
