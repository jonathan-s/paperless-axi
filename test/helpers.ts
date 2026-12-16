export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export interface FetchCall {
  method: string;
  url: string;
  body?: unknown;
  headers: Record<string, string>;
}

export function installFetchMock(
  handler: (call: FetchCall) => Response | Promise<Response>,
): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const call: FetchCall = { method, url, headers };
    if (typeof init?.body === "string") {
      try {
        call.body = JSON.parse(init.body);
      } catch {
        call.body = init.body;
      }
    } else if (init?.body !== undefined) {
      call.body = init.body;
    }
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  return calls;
}

export const TEST_URL = "http://paperless.test:8000";
export const TEST_TOKEN = "secret-token-123";

export function setTestEnv(): void {
  process.env.PAPERLESS_URL = TEST_URL;
  process.env.PAPERLESS_API_KEY = TEST_TOKEN;
}

export function clearTestEnv(): void {
  delete process.env.PAPERLESS_URL;
  delete process.env.PAPERLESS_API_KEY;
  delete process.env.PAPERLESS_TOKEN;
  delete process.env.PAPERLESS_TIMEOUT_MS;
}
