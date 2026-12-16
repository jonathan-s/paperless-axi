import { encode } from "@toon-format/toon";
import { getClient, type PaperlessClient } from "../paperless.js";
import {
  custom,
  field,
  formatCountLine,
  renderHelp,
  renderList,
  renderOutput,
  type FieldDef,
} from "../toon.js";
import { lookupNames } from "./resolve.js";
import { taskSchema } from "./task.js";

interface StatusResponse {
  pngx_version?: string;
}

interface StatisticsResponse {
  documents_total?: number;
  documents_inbox?: number | null;
}

interface DocumentRecord {
  id: number;
  title: string;
  created?: string;
  correspondent?: number | null;
}

const recentDocSchema: FieldDef[] = [
  field("id"),
  field("title"),
  field("created"),
  custom("correspondent", (item) => item._correspondent ?? "none"),
];

async function safe<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch {
    return null;
  }
}

export async function homeCommand(_args: string[]): Promise<string> {
  const client = getClient();

  // Status is the one call that must succeed: it proves the server is reachable
  // and the token works. Everything else degrades to "unknown".
  const status = await client.request<StatusResponse>("/status/");

  const [stats, docsPage, tasksPage] = await Promise.all([
    safe(client.request<StatisticsResponse>("/statistics/")),
    safe(client.getPage<DocumentRecord>("/documents/", { page_size: 5, ordering: "-created" })),
    safe(client.getPage<Record<string, unknown>>("/tasks/", { page_size: 3, ordering: "-date_created" })),
  ]);

  const blocks: string[] = [];

  blocks.push(
    encode({
      server: {
        version: status?.pngx_version ?? "unknown",
      },
    }),
  );

  if (stats) {
    blocks.push(
      encode({
        counts: {
          documents: stats.documents_total ?? null,
          inbox: stats.documents_inbox ?? null,
        },
      }),
    );
  }

  const hints: string[] = [];

  if (docsPage === null) {
    blocks.push("documents: unknown (fetch failed)");
  } else if (docsPage.items.length === 0) {
    blocks.push(formatCountLine({ label: "documents", count: 0, total: docsPage.total }));
    hints.push("Run `paperless-axi doc upload <file>` to add a document");
  } else {
    const corrIds = docsPage.items
      .map((d) => d.correspondent)
      .filter((id): id is number => typeof id === "number");
    const corrNames = await safe(lookupNames(client, "correspondents", corrIds));
    const rows = docsPage.items.map((doc) => ({
      ...doc,
      _correspondent:
        doc.correspondent === null || doc.correspondent === undefined
          ? "none"
          : ((corrNames ?? new Map()).get(doc.correspondent) ?? String(doc.correspondent)),
    }));
    blocks.push(
      formatCountLine({ label: "documents", count: rows.length, total: docsPage.total }),
    );
    blocks.push(renderList("recent_documents", rows, recentDocSchema));
    hints.push("Run `paperless-axi doc list` for more documents");
    hints.push("Run `paperless-axi doc view <id>` for details");
  }

  if (tasksPage === null) {
    blocks.push("tasks: unknown (fetch failed)");
  } else if (tasksPage.items.length === 0) {
    blocks.push("tasks: 0 recent");
  } else {
    blocks.push(
      formatCountLine({ label: "tasks", count: tasksPage.items.length, total: tasksPage.total }),
    );
    blocks.push(renderList("tasks", tasksPage.items, taskSchema));
    hints.push("Run `paperless-axi task list --active` for unfinished tasks");
  }

  if (!stats) {
    hints.push("Run `paperless-axi status` to diagnose missing counts");
  }
  if (hints.length === 0) {
    hints.push("Run `paperless-axi --help` for all commands");
  }
  blocks.push(renderHelp(hints));

  return renderOutput(blocks);
}
