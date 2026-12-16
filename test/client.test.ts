import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { AxiError } from "../src/errors.js";
import { PaperlessClient } from "../src/paperless.js";
import { clearTestEnv, installFetchMock, jsonResponse, setTestEnv, TEST_TOKEN, TEST_URL } from "./helpers.js";

describe("PaperlessClient", () => {
  beforeEach(() => {
    setTestEnv();
  });

  afterEach(() => {
    clearTestEnv();
  });

  it("sends Token auth and parses JSON", async () => {
    const calls = installFetchMock(() => jsonResponse({ count: 1, results: [{ id: 7 }] }));
    const client = new PaperlessClient({ url: TEST_URL, token: TEST_TOKEN, timeoutMs: 5000 });
    const page = await client.getPage<{ id: number }>("/documents/", { page_size: 5 });
    expect(page).toEqual({ items: [{ id: 7 }], total: 1 });
    expect(calls[0].headers.Authorization).toBe(`Token ${TEST_TOKEN}`);
    expect(calls[0].url).toBe(`${TEST_URL}/api/documents/?page_size=5`);
  });

  it("maps 401 to AUTH_REQUIRED and scrubs the token from server messages", async () => {
    installFetchMock(() => jsonResponse({ detail: `bad token ${TEST_TOKEN}` }, 401));
    const client = new PaperlessClient({ url: TEST_URL, token: TEST_TOKEN, timeoutMs: 5000 });
    try {
      await client.request("/documents/");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AxiError);
      const axi = error as AxiError;
      expect(axi.code).toBe("AUTH_REQUIRED");
      expect(axi.message).not.toContain(TEST_TOKEN);
      expect(axi.message).toContain("[REDACTED]");
    }
  });

  it("maps 404, 400, 500 and network failures to distinct codes", async () => {
    const client = new PaperlessClient({ url: TEST_URL, token: TEST_TOKEN, timeoutMs: 5000 });
    for (const [status, code] of [
      [404, "NOT_FOUND"],
      [400, "INVALID_REQUEST"],
      [500, "SERVER_ERROR"],
    ] as const) {
      installFetchMock(() => jsonResponse({ detail: "nope" }, status));
      await expect(client.request("/documents/")).rejects.toMatchObject({ code });
    }
    installFetchMock(() => {
      throw new TypeError("fetch failed");
    });
    await expect(client.request("/documents/")).rejects.toMatchObject({
      code: "CONNECTION_ERROR",
    });
  });

  it("prefers the underlying cause for connection failures", async () => {
    installFetchMock(() => {
      const error = new TypeError("fetch failed");
      (error as TypeError & { cause?: unknown }).cause = new Error("connect ECONNREFUSED 127.0.0.1:8000");
      throw error;
    });
    const client = new PaperlessClient({ url: TEST_URL, token: TEST_TOKEN, timeoutMs: 5000 });
    await expect(client.request("/documents/")).rejects.toThrow(/ECONNREFUSED/);
  });

  it("caps and scrubs error bodies", async () => {
    const body = "x".repeat(2000) + TEST_TOKEN;
    installFetchMock(() => new Response(body, { status: 500, headers: { "content-type": "text/html" } }));
    const client = new PaperlessClient({ url: TEST_URL, token: TEST_TOKEN, timeoutMs: 5000 });
    try {
      await client.request("/documents/");
      expect.unreachable();
    } catch (error) {
      const axi = error as AxiError;
      expect(axi.message).not.toContain(TEST_TOKEN);
      expect(axi.message.length).toBeLessThan(700);
      expect(axi.message).toContain("chars total");
    }
  });

  it("rejects HTML and malformed JSON responses with a structured error", async () => {
    const client = new PaperlessClient({ url: TEST_URL, token: TEST_TOKEN, timeoutMs: 5000 });
    installFetchMock(() => new Response("<html>login</html>", { status: 200, headers: { "content-type": "text/html" } }));
    await expect(client.request("/documents/")).rejects.toMatchObject({ code: "SERVER_ERROR" });
    installFetchMock(() => new Response("{bad", { status: 200, headers: { "content-type": "application/json" } }));
    await expect(client.request("/documents/")).rejects.toMatchObject({ code: "SERVER_ERROR" });
  });

  it("handles both plain-array and paginated list shapes", async () => {
    const client = new PaperlessClient({ url: TEST_URL, token: TEST_TOKEN, timeoutMs: 5000 });
    installFetchMock(() => jsonResponse([{ id: 1 }, { id: 2 }]));
    expect(await client.getPage("/tags/")).toEqual({
      items: [{ id: 1 }, { id: 2 }],
      total: 2,
    });
  });

  it("posts multipart uploads without a JSON content type", async () => {
    const calls = installFetchMock(() => jsonResponse("task-uuid"));
    const client = new PaperlessClient({ url: TEST_URL, token: TEST_TOKEN, timeoutMs: 5000 });
    const task = await client.uploadDocument("package.json", { title: "pkg", tags: [1, 2] });
    expect(task).toBe("task-uuid");
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url).toBe(`${TEST_URL}/api/documents/post_document/`);
    expect(calls[0].headers["Content-Type"]).toBeUndefined();
    expect(calls[0].body).toBeInstanceOf(FormData);
  });
});
