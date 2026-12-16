import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { loadConfig, type PaperlessConfig } from "./config.js";
import {
  AxiError,
  connectionError,
  httpError,
  scrubCredentials,
  timeoutError,
} from "./errors.js";

export type QueryValue =
  | string
  | number
  | boolean
  | undefined
  | null
  | Array<string | number>;

export interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, QueryValue>;
}

export interface Page<T> {
  items: T[];
  total: number;
}

export interface UploadMetadata {
  title?: string;
  created?: string;
  correspondent?: number;
  document_type?: number;
  storage_path?: number;
  tags?: number[];
  archive_serial_number?: number;
}

/**
 * Thin Paperless-ngx REST client.
 *
 * Endpoint map and request conventions follow paperless-ngx-mcp
 * (cubinet-code/paperless-ngx-mcp, ISC); see NOTICE.
 */
export class PaperlessClient {
  private readonly config: PaperlessConfig;

  constructor(config: PaperlessConfig) {
    this.config = config;
  }

  get url(): string {
    return this.config.url;
  }

  buildUrl(path: string, query?: Record<string, QueryValue>): string {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const url = new URL(`${this.config.url}/api${normalizedPath}`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === "") continue;
        if (Array.isArray(value)) {
          for (const item of value) url.searchParams.append(key, String(item));
        } else {
          url.searchParams.set(key, String(value));
        }
      }
    }
    return url.toString();
  }

  private async fetch(
    path: string,
    method: string,
    init: RequestInit,
    query?: Record<string, QueryValue>,
  ): Promise<Response> {
    try {
      return await fetch(this.buildUrl(path, query), {
        ...init,
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch (error: unknown) {
      if (
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError")
      ) {
        throw timeoutError(method, path, this.config.timeoutMs);
      }
      if (error instanceof Error && error.message === "fetch failed") {
        throw connectionError(error, this.config.token);
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new AxiError(
        scrubCredentials(`Request failed (${method} ${path}): ${message}`, this.config.token),
        "UNKNOWN",
      );
    }
  }

  private async errorFromResponse(res: Response, method: string, path: string): Promise<AxiError> {
    let body: unknown = null;
    try {
      const text = await res.text();
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
    } catch {
      body = null;
    }
    return httpError(res.status, body, method, path, this.config.token);
  }

  private baseHeaders(accept = "application/json"): Record<string, string> {
    return {
      Authorization: `Token ${this.config.token}`,
      Accept: accept,
    };
  }

  async request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
    const method = (options.method ?? "GET").toUpperCase();
    const isForm = options.body instanceof FormData;
    const headers = this.baseHeaders();
    let body: BodyInit | undefined;
    if (options.body !== undefined) {
      if (isForm) {
        body = options.body as FormData;
      } else if (typeof options.body === "string") {
        body = options.body;
        headers["Content-Type"] = "application/json";
      } else {
        body = JSON.stringify(options.body);
        headers["Content-Type"] = "application/json";
      }
    }

    const res = await this.fetch(path, method, { method, headers, body }, options.query);
    if (!res.ok) throw await this.errorFromResponse(res, method, path);
    if (res.status === 204) return undefined as T;
    const contentType = res.headers.get("content-type") ?? "";
    const text = await res.text();
    if (text === "") return undefined as T;
    if (contentType.includes("text/html") || text.trimStart().startsWith("<")) {
      throw new AxiError(
        `Paperless returned HTML instead of JSON (${method} ${path})`,
        "SERVER_ERROR",
        ["Check PAPERLESS_URL points at the Paperless API, not a proxy or login page"],
      );
    }
    if (contentType.includes("application/json")) {
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new AxiError(
          `Paperless returned malformed JSON (${method} ${path})`,
          "SERVER_ERROR",
          ["Retry once; check the Paperless server logs if it persists"],
        );
      }
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }

  /** Fetch a paginated (or plain array) list endpoint. */
  async getPage<T>(path: string, query: Record<string, QueryValue> = {}): Promise<Page<T>> {
    const data = await this.request<unknown>(path, { query });
    if (Array.isArray(data)) {
      return { items: data as T[], total: data.length };
    }
    if (data && typeof data === "object" && "results" in data) {
      const record = data as { results?: T[]; count?: number };
      const items = Array.isArray(record.results) ? record.results : [];
      return { items, total: typeof record.count === "number" ? record.count : items.length };
    }
    return { items: [], total: 0 };
  }

  /** GET a binary resource such as a download or thumbnail. */
  async requestBinary(
    path: string,
    options: RequestOptions = {},
  ): Promise<{ bytes: Uint8Array; filename?: string }> {
    const method = (options.method ?? "GET").toUpperCase();
    const res = await this.fetch(
      path,
      method,
      { method, headers: this.baseHeaders("*/*") },
      options.query,
    );
    if (!res.ok) throw await this.errorFromResponse(res, method, path);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const filename = parseContentDisposition(res.headers.get("content-disposition"));
    return { bytes, filename };
  }

  /** POST a multipart document to the consumption endpoint; returns the task id. */
  async uploadDocument(filePath: string, metadata: UploadMetadata = {}): Promise<string> {
    const data = await readFile(filePath);
    const filename = basename(filePath);
    const form = new FormData();
    form.append("document", new Blob([new Uint8Array(data)]), filename);

    if (metadata.title) form.append("title", metadata.title);
    if (metadata.created) form.append("created", metadata.created);
    if (metadata.correspondent !== undefined) {
      form.append("correspondent", String(metadata.correspondent));
    }
    if (metadata.document_type !== undefined) {
      form.append("document_type", String(metadata.document_type));
    }
    if (metadata.storage_path !== undefined) {
      form.append("storage_path", String(metadata.storage_path));
    }
    for (const tag of metadata.tags ?? []) form.append("tags", String(tag));
    if (metadata.archive_serial_number !== undefined) {
      form.append("archive_serial_number", String(metadata.archive_serial_number));
    }

    const result = await this.request<unknown>("/documents/post_document/", {
      method: "POST",
      body: form,
    });
    if (typeof result === "string") return result;
    if (result && typeof result === "object") {
      const record = result as Record<string, unknown>;
      for (const key of ["task_id", "task", "id"]) {
        if (typeof record[key] === "string") return record[key] as string;
      }
    }
    return "unknown";
  }
}

function parseContentDisposition(header: string | null): string | undefined {
  if (!header) return undefined;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      return utf8[1];
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain?.[1];
}

/** Build a client from the current environment on every call (cheap; never cached). */
export function getClient(env: NodeJS.ProcessEnv = process.env): PaperlessClient {
  return new PaperlessClient(loadConfig(env));
}
