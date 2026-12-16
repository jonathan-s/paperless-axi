import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { AxiError } from "../src/errors.js";
import { loadConfig } from "../src/config.js";

describe("config", () => {
  const original = { ...process.env };

  beforeEach(() => {
    process.env = { ...original };
    delete process.env.PAPERLESS_URL;
    delete process.env.PAPERLESS_API_KEY;
    delete process.env.PAPERLESS_TOKEN;
    delete process.env.PAPERLESS_TIMEOUT_MS;
  });

  afterEach(() => {
    process.env = { ...original };
  });

  it("fails with CONFIG_ERROR when url or token is missing", () => {
    try {
      loadConfig();
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AxiError);
      const axi = error as AxiError;
      expect(axi.code).toBe("CONFIG_ERROR");
      expect(axi.message).toContain("PAPERLESS_URL");
      expect(axi.message).toContain("PAPERLESS_API_KEY");
      expect(axi.suggestions.join("\n")).toContain("export PAPERLESS_URL");
    }
  });

  it("accepts PAPERLESS_TOKEN as a token alias", () => {
    process.env.PAPERLESS_URL = "http://localhost:8000/";
    process.env.PAPERLESS_TOKEN = "tok";
    expect(loadConfig()).toMatchObject({ url: "http://localhost:8000", token: "tok" });
  });

  it("strips trailing slash and a trailing /api", () => {
    process.env.PAPERLESS_URL = "https://docs.example.com/paperless/api/";
    process.env.PAPERLESS_API_KEY = "tok";
    expect(loadConfig().url).toBe("https://docs.example.com/paperless");
  });

  it("rejects non-http URLs", () => {
    process.env.PAPERLESS_URL = "ftp://example.com";
    process.env.PAPERLESS_API_KEY = "tok";
    expect(() => loadConfig()).toThrow(/must use http or https/);
  });

  it("rejects embedded credentials in PAPERLESS_URL", () => {
    process.env.PAPERLESS_URL = "http://alice:secret@paperless.lan";
    process.env.PAPERLESS_API_KEY = "tok";
    expect(() => loadConfig()).toThrow(/must not embed credentials/);
  });

  it("drops query/hash and handles a host named api", () => {
    process.env.PAPERLESS_URL = "http://api";
    process.env.PAPERLESS_API_KEY = "tok";
    expect(loadConfig().url).toBe("http://api");
    process.env.PAPERLESS_URL = "http://host:8000/?a=b#frag";
    expect(loadConfig().url).toBe("http://host:8000");
  });

  it("parses PAPERLESS_TIMEOUT_MS", () => {
    process.env.PAPERLESS_URL = "http://localhost:8000";
    process.env.PAPERLESS_API_KEY = "tok";
    process.env.PAPERLESS_TIMEOUT_MS = "1500";
    expect(loadConfig().timeoutMs).toBe(1500);
    process.env.PAPERLESS_TIMEOUT_MS = "soon";
    expect(() => loadConfig()).toThrow(/PAPERLESS_TIMEOUT_MS/);
  });
});
