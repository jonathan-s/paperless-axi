import { encode } from "@toon-format/toon";
import { getClient } from "../paperless.js";
import { custom, field, formatCountLine, renderHelp, renderList, renderOutput, } from "../toon.js";
import { lookupNames } from "./resolve.js";
import { taskSchema } from "./task.js";
const recentDocSchema = [
    field("id"),
    field("title"),
    field("created"),
    custom("correspondent", (item) => item._correspondent ?? "none"),
];
async function safe(promise) {
    try {
        return await promise;
    }
    catch {
        return null;
    }
}
export async function homeCommand(_args) {
    const client = getClient();
    // Status is the one call that must succeed: it proves the server is reachable
    // and the token works. Everything else degrades to "unknown".
    const status = await client.request("/status/");
    const [stats, docsPage, tasksPage] = await Promise.all([
        safe(client.request("/statistics/")),
        safe(client.getPage("/documents/", { page_size: 5, ordering: "-created" })),
        safe(client.getPage("/tasks/", { page_size: 3, ordering: "-date_created" })),
    ]);
    const blocks = [];
    blocks.push(encode({
        server: {
            version: status?.pngx_version ?? "unknown",
        },
    }));
    if (stats) {
        blocks.push(encode({
            counts: {
                documents: stats.documents_total ?? null,
                inbox: stats.documents_inbox ?? null,
            },
        }));
    }
    const hints = [];
    if (docsPage === null) {
        blocks.push("documents: unknown (fetch failed)");
    }
    else if (docsPage.items.length === 0) {
        blocks.push(formatCountLine({ label: "documents", count: 0, total: docsPage.total }));
        hints.push("Run `paperless-axi doc upload <file>` to add a document");
    }
    else {
        const corrIds = docsPage.items
            .map((d) => d.correspondent)
            .filter((id) => typeof id === "number");
        const corrNames = await safe(lookupNames(client, "correspondents", corrIds));
        const rows = docsPage.items.map((doc) => ({
            ...doc,
            _correspondent: doc.correspondent === null || doc.correspondent === undefined
                ? "none"
                : ((corrNames ?? new Map()).get(doc.correspondent) ?? String(doc.correspondent)),
        }));
        blocks.push(formatCountLine({ label: "documents", count: rows.length, total: docsPage.total }));
        blocks.push(renderList("recent_documents", rows, recentDocSchema));
        hints.push("Run `paperless-axi doc list` for more documents");
        hints.push("Run `paperless-axi doc view <id>` for details");
    }
    if (tasksPage === null) {
        blocks.push("tasks: unknown (fetch failed)");
    }
    else if (tasksPage.items.length === 0) {
        blocks.push("tasks: 0 recent");
    }
    else {
        blocks.push(formatCountLine({ label: "tasks", count: tasksPage.items.length, total: tasksPage.total }));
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
//# sourceMappingURL=home.js.map