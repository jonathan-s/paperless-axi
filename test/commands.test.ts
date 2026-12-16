import { beforeEach, afterEach, describe, expect, it } from "vitest";
import { AxiError } from "../src/errors.js";
import { docCommand } from "../src/commands/doc.js";
import { apiCommand } from "../src/commands/api.js";
import { homeCommand } from "../src/commands/home.js";
import { statusCommand } from "../src/commands/status.js";
import { taskCommand } from "../src/commands/task.js";
import { trashCommand } from "../src/commands/trash.js";
import { RESOURCE_COMMANDS, resourceHelp } from "../src/commands/resources.js";
import { RESOURCES } from "../src/commands/resources.js";
import { clearTestEnv, installFetchMock, jsonResponse, setTestEnv } from "./helpers.js";

const doc = {
  id: 42,
  title: "Invoice 2026-01",
  content: "Total amount due: 100 EUR",
  created: "2026-01-05",
  added: "2026-01-06T10:00:00Z",
  correspondent: 3,
  document_type: 2,
  tags: [4, 5],
  archive_serial_number: 99,
  page_count: 2,
};

describe("doc command", () => {
  beforeEach(() => {
    setTestEnv();
  });
  afterEach(() => {
    clearTestEnv();
  });

  it("lists documents with minimal schema and resolved correspondent names", async () => {
    const calls = installFetchMock((call) => {
      const url = new URL(call.url);
      if (url.pathname === "/api/documents/") {
        return jsonResponse({
          count: 30,
          results: [
            { id: 1, title: "Tax return", created: "2026-02-01", correspondent: 3, content: "x".repeat(5000) },
            { id: 2, title: "Receipt", created: "2026-02-02", correspondent: null, content: "hidden" },
          ],
        });
      }
      if (url.pathname === "/api/correspondents/") {
        return jsonResponse({ count: 1, results: [{ id: 3, name: "ACME" }] });
      }
      return jsonResponse({}, 404);
    });

    const output = await docCommand(["list", "--limit", "2"]);
    expect(output).toContain("documents: 2 of 30 total");
    expect(output).toContain("1,Tax return,2026-02-01,ACME");
    expect(output).toContain("2,Receipt,2026-02-02,none");
    expect(output).not.toContain("hidden");
    expect(output).toContain("--limit <n>");
    const docCall = calls.find((c) => c.url.includes("/api/documents/"));
    expect(docCall?.url).toContain("page_size=2");
    expect(docCall?.url).toContain("ordering=-created");
  });

  it("reports definitive empty states", async () => {
    installFetchMock(() => jsonResponse({ count: 0, results: [] }));
    const output = await docCommand(["list"]);
    expect(output).toContain("documents: 0 found");
    expect(output).toContain("paperless-axi doc upload <file>");
  });

  it("shows a detail view with resolved names and truncation hint", async () => {
    const longDoc = { ...doc, content: "a".repeat(2000) };
    installFetchMock((call) => {
      const url = new URL(call.url);
      if (url.pathname === "/api/documents/42/") return jsonResponse(longDoc);
      if (url.pathname === "/api/correspondents/3/") return jsonResponse({ id: 3, name: "ACME" });
      if (url.pathname === "/api/document_types/2/") return jsonResponse({ id: 2, name: "Invoice" });
      if (url.pathname === "/api/tags/") {
        return jsonResponse({
          count: 2,
          results: [
            { id: 4, name: "tax" },
            { id: 5, name: "2026" },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    const output = await docCommand(["view", "42"]);
    expect(output).toContain("title: Invoice 2026-01");
    expect(output).toContain("correspondent: ACME (3)");
    expect(output).toContain("type: Invoice (2)");
    expect(output).toContain('tags: "tax (4), 2026 (5)"');
    expect(output).toContain("asn: 99");
    expect(output).toContain("content_truncated: 800 of 2000 chars");
    expect(output).toContain("paperless-axi doc content 42 --full");
  });

  it("updates metadata and computes tag additions", async () => {
    const calls = installFetchMock((call) => {
      const url = new URL(call.url);
      if (url.pathname === "/api/documents/42/") {
        if (call.method === "PATCH") {
          return jsonResponse({ ...doc, title: "Renamed", tags: [4, 5, 9] });
        }
        return jsonResponse(doc);
      }
      if (url.pathname === "/api/tags/") {
        return jsonResponse({ count: 1, results: [{ id: 9, name: "filed" }] });
      }
      return jsonResponse({}, 404);
    });

    const output = await docCommand(["update", "42", "--title", "Renamed", "--add-tag", "filed"]);
    expect(output).toContain("updated: 42");
    expect(output).toContain('fields: "title,tags"');
    const patch = calls.find((c) => c.method === "PATCH");
    expect(patch?.body).toEqual({ title: "Renamed", tags: [4, 5, 9] });
  });

  it("rejects --set-tags combined with --add-tag/--remove-tag", async () => {
    installFetchMock(() => jsonResponse({}, 404));
    await expect(
      docCommand(["update", "42", "--set-tags", "a", "--remove-tag", "b"]),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("reports validation errors before configuration errors", async () => {
    clearTestEnv();
    await expect(docCommand(["view"])).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(taskCommand(["list", "--status", "bogus"])).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
    setTestEnv();
  });

  it("keeps the resolved correspondent when --fields repeats a base column", async () => {
    installFetchMock((call) => {
      const url = new URL(call.url);
      if (url.pathname === "/api/documents/") {
        return jsonResponse({
          count: 1,
          results: [{ id: 1, title: "Tax return", created: "2026-02-01", correspondent: 3 }],
        });
      }
      if (url.pathname === "/api/correspondents/") {
        return jsonResponse({ count: 1, results: [{ id: 3, name: "ACME" }] });
      }
      return jsonResponse({}, 404);
    });
    const output = await docCommand(["list", "--fields", "correspondent,page_count"]);
    expect(output).toContain("1,Tax return,2026-02-01,ACME");
  });

  it("reports mutable flags on --json safely", async () => {
    installFetchMock(() => jsonResponse({}, 404));
    await expect(
      RESOURCE_COMMANDS["tag"](["create", "--json", '{"__proto__":{"name":"x"}}']),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", message: expect.stringContaining("--name") });
  });

  it("rejects --query on share-link (no name field) and --data with GET api", async () => {
    installFetchMock(() => jsonResponse({}, 404));
    await expect(
      RESOURCE_COMMANDS["share-link"](["list", "--query", "foo"]),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(
      apiCommand(["documents/", "--method", "GET", "--data", "{}"]),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(apiCommand(["../../admin/"])).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("rejects doc update with no changes", async () => {
    installFetchMock(() => jsonResponse({}, 404));
    await expect(docCommand(["update", "42"])).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("treats deleting an already-deleted document as a no-op", async () => {
    installFetchMock(() => jsonResponse({ detail: "Not found." }, 404));
    const output = await docCommand(["delete", "42"]);
    expect(output).toContain("already deleted (no-op)");
  });

  it("lists notes, truncating long ones, and adds a note", async () => {
    const calls = installFetchMock((call) => {
      const url = new URL(call.url);
      if (url.pathname === "/api/documents/42/notes/") {
        if (call.method === "POST") {
          return jsonResponse([
            { id: 1, note: "existing", created: "2026-01-01", user: { username: "alice" } },
            { id: 2, note: "added note", created: "2026-01-02", user: { username: "alice" } },
          ]);
        }
        return jsonResponse([
          { id: 1, note: "n".repeat(300), created: "2026-01-01", user: { username: "alice" } },
        ]);
      }
      return jsonResponse({}, 404);
    });

    const listed = await docCommand(["notes", "42"]);
    expect(listed).toContain("notes: 1");
    expect(listed).toContain("alice");
    expect(listed).toContain("doc notes 42 --full");

    const added = await docCommand(["add-note", "42", "--text", "added note"]);
    expect(added).toContain("added: 42");
    expect(added).toContain("id: 2");
    const post = calls.find((c) => c.method === "POST");
    expect(post?.body).toEqual({ note: "added note" });
  });

  it("rejects unknown doc flags with valid flags inline", async () => {
    await expect(docCommand(["list", "--stat", "open"])).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: expect.stringContaining("--stat"),
    });
  });

  it("rejects an unknown doc subcommand", async () => {
    await expect(docCommand(["nope"])).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});

describe("resource commands", () => {
  beforeEach(() => {
    setTestEnv();
  });
  afterEach(() => {
    clearTestEnv();
  });

  it("creates, updates, lists and deletes tags idempotently", async () => {
    let deleteCalls = 0;
    const calls = installFetchMock((call) => {
      const url = new URL(call.url);
      if (url.pathname === "/api/tags/" && call.method === "GET") {
        return jsonResponse({ count: 1, results: [{ id: 4, name: "invoice", document_count: 2 }] });
      }
      if (url.pathname === "/api/tags/" && call.method === "POST") {
        return jsonResponse({ id: 5, name: "filed" });
      }
      if (url.pathname === "/api/tags/5/" && call.method === "PATCH") {
        return jsonResponse({ id: 5, name: "filed2" });
      }
      if (url.pathname === "/api/tags/5/" && call.method === "DELETE") {
        deleteCalls++;
        if (deleteCalls === 1) return new Response(null, { status: 204 });
        return jsonResponse({ detail: "Not found." }, 404);
      }
      return jsonResponse({ detail: "Not found." }, 404);
    });

    const list = await RESOURCE_COMMANDS["tag"](["list"]);
    expect(list).toContain("tags: 1");
    expect(list).toContain("4,invoice,2");

    const created = await RESOURCE_COMMANDS["tag"](["create", "--name", "filed", "--color", "ff0000", "--match", "a,b"]);
    expect(created).toContain("created: 5");
    const post = calls.find((c) => c.method === "POST");
    expect(post?.body).toEqual({ name: "filed", color: "ff0000", match: ["a", "b"] });

    const updated = await RESOURCE_COMMANDS["tag"](["update", "5", "--name", "filed2"]);
    expect(updated).toContain("updated: 5");

    const deleted = await RESOURCE_COMMANDS["tag"](["delete", "5"]);
    expect(deleted).toContain("deleted: 5");

    const noop = await RESOURCE_COMMANDS["tag"](["delete", "5"]);
    expect(noop).toContain("already absent (no-op)");
  });

  it("requires required flags on create and rejects unknown flags", async () => {
    installFetchMock(() => jsonResponse({}, 404));
    await expect(RESOURCE_COMMANDS["tag"](["create", "--color", "fff"])).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: expect.stringContaining("--name"),
    });
    await expect(RESOURCE_COMMANDS["tag"](["create", "--bogus"])).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("mentions every declared flag in help", () => {
    for (const def of Object.values(RESOURCES)) {
      const help = resourceHelp(def);
      for (const flagDef of def.flags) {
        expect(help).toContain(flagDef.help);
      }
    }
  });
});

describe("other commands", () => {
  beforeEach(() => {
    setTestEnv();
  });
  afterEach(() => {
    clearTestEnv();
  });

  it("renders home dashboard from status, statistics, documents and tasks", async () => {
    installFetchMock((call) => {
      const url = new URL(call.url);
      if (url.pathname === "/api/status/") return jsonResponse({ pngx_version: "3.6.1" });
      if (url.pathname === "/api/statistics/") {
        return jsonResponse({ documents_total: 120, documents_inbox: 3 });
      }
      if (url.pathname === "/api/documents/") {
        return jsonResponse({
          count: 120,
          results: [{ id: 1, title: "Tax return", created: "2026-02-01", correspondent: 3 }],
        });
      }
      if (url.pathname === "/api/correspondents/") {
        return jsonResponse({ count: 1, results: [{ id: 3, name: "ACME" }] });
      }
      if (url.pathname === "/api/tasks/") {
        return jsonResponse({
          count: 1,
          results: [
            {
              id: 9,
              task_type: "consume_file",
              status: "pending",
              input_data: { filename: "scan.pdf" },
              date_created: "2026-02-03T10:00:00Z",
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    const output = await homeCommand([]);
    expect(output).toContain("version: 3.6.1");
    expect(output).toContain("documents: 120");
    expect(output).toContain("inbox: 3");
    expect(output).toContain("recent_documents[1]{id,title,created,correspondent}:");
    expect(output).toContain("1,Tax return,2026-02-01,ACME");
    expect(output).toContain("tasks[1]{id,task,status,file,created}:");
    expect(output).toContain("scan.pdf");
  });

  it("prints server status and collection counts", async () => {
    installFetchMock((call) => {
      const url = new URL(call.url);
      if (url.pathname === "/api/status/") {
        return jsonResponse({ pngx_version: "3.6.1", server_os: "linux", install_type: "docker" });
      }
      if (url.pathname === "/api/statistics/") {
        return jsonResponse({ documents_total: 120, tag_count: 8 });
      }
      return jsonResponse({}, 404);
    });

    const output = await statusCommand([]);
    expect(output).toContain("version: 3.6.1");
    expect(output).toContain("documents: 120");
    expect(output).toContain("tags: 8");
  });

  it("lists tasks, filtering by status and active", async () => {
    const calls = installFetchMock(() =>
      jsonResponse({
        count: 1,
        results: [
          {
            id: 9,
            task_name: "consume_file",
            status: "PENDING",
            task_file_name: "scan.pdf",
            date_created: "2026-02-03T10:00:00Z",
          },
        ],
      }),
    );
    const output = await taskCommand(["list", "--status", "PENDING", "--active"]);
    expect(output).toContain("tasks: 1");
    expect(output).toContain("consume_file,pending,scan.pdf");
    expect(calls[0].url).toContain("status=pending");
    expect(calls[0].url).toContain("is_complete=false");
    await expect(taskCommand(["list", "--status", "bogus"])).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("rejects --active combined with a terminal --status", async () => {
    installFetchMock(() => jsonResponse({}, 404));
    await expect(taskCommand(["list", "--active", "--status", "success"])).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("restores a trashed document and treats an already-restored one as a no-op", async () => {
    const calls = installFetchMock((call) => {
      if (call.method === "POST") {
        const body = call.body as { documents?: number[] };
        if (body.documents?.[0] === 99) {
          return jsonResponse({ documents: ["Some documents in the list have not yet been deleted."] }, 400);
        }
        return jsonResponse({ result: "OK", doc_ids: body.documents });
      }
      return jsonResponse({ count: 0, results: [] });
    });

    const restored = await trashCommand(["restore", "42"]);
    expect(restored).toContain("restored: 42");
    expect(calls[0].body).toEqual({ action: "restore", documents: [42] });

    const noop = await trashCommand(["restore", "99"]);
    expect(noop).toContain("not in trash (no-op)");
  });

  it("requires --confirm for emptying the trash", async () => {
    installFetchMock(() => jsonResponse({}, 404));
    await expect(trashCommand(["empty"])).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("calls raw API paths with inferred method and exposes JSON payloads", async () => {
    const calls = installFetchMock(() => jsonResponse({ id: 5, title: "Renamed" }));
    const output = await apiCommand([
      "documents/5/",
      "--method",
      "PATCH",
      "--data",
      '{"title":"Renamed"}',
    ]);
    expect(output).toContain("title: Renamed");
    expect(calls[0].method).toBe("PATCH");
    expect(calls[0].url).toContain("/api/documents/5/");
    await expect(apiCommand(["documents/5/", "--method", "NOPE"])).rejects.toBeInstanceOf(
      AxiError,
    );
  });

  it("surfaces missing config as CONFIG_ERROR", async () => {
    clearTestEnv();
    await expect(homeCommand([])).rejects.toMatchObject({ code: "CONFIG_ERROR" });
  });
});
