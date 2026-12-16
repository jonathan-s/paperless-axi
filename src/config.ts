import { AxiError } from "./errors.js";

export interface PaperlessConfig {
  url: string;
  token: string;
  timeoutMs: number;
}

export const DEFAULT_TIMEOUT_MS = 60_000;

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AxiError(
      `PAPERLESS_URL is not a valid URL: ${trimmed}`,
      "CONFIG_ERROR",
      ["Set PAPERLESS_URL to e.g. http://localhost:8000"],
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AxiError(
      `PAPERLESS_URL must use http or https, got ${parsed.protocol}`,
      "CONFIG_ERROR",
    );
  }
  let url = trimmed.replace(/\/+$/, "");
  if (url.endsWith("/api")) url = url.slice(0, -"/api".length);
  return url;
}

function parseTimeout(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_TIMEOUT_MS;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new AxiError(
      `PAPERLESS_TIMEOUT_MS must be a positive number, got "${raw}"`,
      "CONFIG_ERROR",
    );
  }
  return value;
}

/** Read Paperless connection settings from the environment. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): PaperlessConfig {
  const urlRaw = env.PAPERLESS_URL;
  const token = env.PAPERLESS_API_KEY ?? env.PAPERLESS_TOKEN;

  const missing: string[] = [];
  if (!urlRaw || urlRaw.trim() === "") missing.push("PAPERLESS_URL");
  if (!token || token.trim() === "") missing.push("PAPERLESS_API_KEY");

  if (missing.length > 0) {
    throw new AxiError(
      `Missing Paperless configuration: ${missing.join(", ")}`,
      "CONFIG_ERROR",
      [
        "export PAPERLESS_URL=http://localhost:8000",
        "export PAPERLESS_API_KEY=<your Paperless API token>",
      ],
    );
  }

  return {
    url: normalizeUrl(urlRaw as string),
    token: (token as string).trim(),
    timeoutMs: parseTimeout(env.PAPERLESS_TIMEOUT_MS),
  };
}
