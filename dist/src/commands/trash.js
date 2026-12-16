import { encode } from "@toon-format/toon";
import { rejectUnknownFlags, requireNumber, takeBoolFlag, takePositional, takeRequiredFlag, } from "../args.js";
import { AxiError } from "../errors.js";
import { getClient } from "../paperless.js";
import { field, formatCountLine, renderHelp, renderList, renderOutput, } from "../toon.js";
export const TRASH_FLAGS = {
    list: ["--limit"],
    restore: [],
    empty: ["--confirm"],
};
export const TRASH_HELP = `usage: paperless-axi trash <subcommand> [args] [flags]
subcommands[3]:
  list, restore <id>, empty
flags{list}:
  --limit <n> (default 25)
flags{restore}: (none)
flags{empty}:
  --confirm (required; permanently deletes everything in the trash)
examples:
  paperless-axi trash list
  paperless-axi trash restore 42
  paperless-axi trash empty --confirm`;
function requireId(args, usage) {
    const raw = takePositional(args);
    if (raw === undefined) {
        throw new AxiError(`Missing document id: ${usage}`, "VALIDATION_ERROR", [
            "Run `paperless-axi trash list` to see trashed documents",
        ]);
    }
    return requireNumber(raw, "document");
}
async function listTrash(args) {
    const limitRaw = takeRequiredFlag(args, "--limit");
    let limit = 25;
    if (limitRaw !== undefined) {
        limit = Number(limitRaw);
        if (!Number.isInteger(limit) || limit <= 0) {
            throw new AxiError(`--limit requires a positive integer, got "${limitRaw}"`, "VALIDATION_ERROR");
        }
    }
    if (args.length > 0) {
        throw new AxiError(`unexpected argument: ${args[0]}`, "VALIDATION_ERROR", [
            "paperless-axi trash list [--limit <n>]",
        ]);
    }
    const client = getClient();
    const page = await client.getPage("/trash/", {
        page_size: limit,
        ordering: "-deleted_at",
    });
    if (page.items.length === 0) {
        return renderOutput([
            formatCountLine({ label: "trashed documents", count: 0, total: page.total }),
            renderHelp([`Run \`paperless-axi doc list\` to see active documents`]),
        ]);
    }
    const hints = [
        "Run `paperless-axi trash restore <id>` to restore a document",
    ];
    if (page.total > page.items.length) {
        hints.push(`Run \`paperless-axi trash list --limit <n>\` to see more than ${page.items.length}`);
    }
    return renderOutput([
        formatCountLine({ label: "trashed documents", count: page.items.length, total: page.total }),
        renderList("trash", page.items, [field("id"), field("title"), field("deleted_at")]),
        renderHelp(hints),
    ]);
}
async function restoreTrash(args) {
    const id = requireId(args, "paperless-axi trash restore <id>");
    if (args.length > 0) {
        throw new AxiError(`unexpected argument: ${args[0]}`, "VALIDATION_ERROR", [
            "paperless-axi trash restore <id>",
        ]);
    }
    const client = getClient();
    try {
        await client.request("/trash/", {
            method: "POST",
            body: { action: "restore", documents: [id] },
        });
    }
    catch (error) {
        if (error instanceof AxiError &&
            error.code === "INVALID_REQUEST" &&
            error.message.toLowerCase().includes("have not yet been deleted")) {
            return encode({ trash: { restored: id, status: "not in trash (no-op)" } });
        }
        if (error instanceof AxiError && error.code === "NOT_FOUND") {
            return encode({ trash: { restored: id, status: "not in trash (no-op)" } });
        }
        throw error;
    }
    return renderOutput([
        encode({ trash: { restored: id } }),
        renderHelp([`Run \`paperless-axi doc view ${id}\` to verify`]),
    ]);
}
async function emptyTrash(args) {
    const confirm = takeBoolFlag(args, "--confirm");
    if (args.length > 0) {
        throw new AxiError(`unexpected argument: ${args[0]}`, "VALIDATION_ERROR", [
            "paperless-axi trash empty --confirm",
        ]);
    }
    if (!confirm) {
        throw new AxiError("trash empty permanently deletes every trashed document; pass --confirm to proceed", "VALIDATION_ERROR", ["paperless-axi trash empty --confirm", "paperless-axi trash list"]);
    }
    await getClient().request("/trash/", { method: "POST", body: { action: "empty" } });
    return encode({ trash: { emptied: "ok" } });
}
export async function trashCommand(args) {
    const sub = args[0];
    if (sub === "--help" || sub === "-h" || sub === undefined)
        return TRASH_HELP;
    const known = TRASH_FLAGS[sub];
    if (!known) {
        throw new AxiError(`Unknown trash subcommand: ${sub}`, "VALIDATION_ERROR", [
            "Available subcommands: list, restore, empty",
            "Run `paperless-axi trash --help` for usage",
        ]);
    }
    const rest = args.slice(1);
    if (rest.includes("--help") || rest.includes("-h"))
        return TRASH_HELP;
    rejectUnknownFlags(rest, known, "trash", sub);
    switch (sub) {
        case "list":
            return listTrash(rest);
        case "restore":
            return restoreTrash(rest);
        default:
            return emptyTrash(rest);
    }
}
//# sourceMappingURL=trash.js.map