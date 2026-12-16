import {
  rejectUnknownFlags,
  takeBoolFlag,
  takeRequiredFlag,
} from "../args.js";
import { AxiError } from "../errors.js";
import { getClient, type QueryValue } from "../paperless.js";
import {
  custom,
  field,
  formatCountLine,
  renderHelp,
  renderList,
  renderOutput,
  type FieldDef,
} from "../toon.js";

export const TASK_FLAGS: Record<string, readonly string[]> = {
  list: ["--limit", "--status", "--active"],
};

export const TASK_HELP = `usage: paperless-axi task <subcommand> [flags]
subcommands[1]:
  list
flags{list}:
  --limit <n> (default 20), --status <pending|started|success|failure|revoked>, --active (only unfinished tasks)
examples:
  paperless-axi task list
  paperless-axi task list --active
  paperless-axi task list --status failure --limit 10`;

const TASK_STATUS_VALUES = new Set(["pending", "started", "success", "failure", "revoked"]);

export const taskSchema: FieldDef[] = [
  field("id"),
  custom("task", (item) => item.task_type ?? item.task_name ?? null),
  custom("status", (item) =>
    typeof item.status === "string" ? item.status.toLowerCase() : (item.status ?? null),
  ),
  custom("file", (item) => {
    const input = item.input_data;
    if (input && typeof input === "object" && typeof (input as Record<string, unknown>).filename === "string") {
      return (input as Record<string, unknown>).filename;
    }
    return item.task_file_name ?? null;
  }),
  field("date_created", "created"),
];

function parseLimit(raw: string | undefined): number {
  if (raw === undefined) return 20;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AxiError(`--limit requires a positive integer, got "${raw}"`, "VALIDATION_ERROR");
  }
  return n;
}

async function listTasks(args: string[]): Promise<string> {
  const limit = parseLimit(takeRequiredFlag(args, "--limit"));
  const statusRaw = takeRequiredFlag(args, "--status");
  const active = takeBoolFlag(args, "--active");
  if (args.length > 0) {
    throw new AxiError(`unexpected argument: ${args[0]}`, "VALIDATION_ERROR", [
      "paperless-axi task list [--limit <n>] [--status <state>] [--active]",
    ]);
  }

  let status: string | undefined;
  if (statusRaw !== undefined) {
    status = statusRaw.toLowerCase();
    if (!TASK_STATUS_VALUES.has(status)) {
      throw new AxiError(
        `Invalid --status "${statusRaw}": expected one of pending, started, success, failure, revoked`,
        "VALIDATION_ERROR",
        ["Run `paperless-axi task list --help` for usage"],
      );
    }
  }
  if (active && status !== undefined && ["success", "failure", "revoked"].includes(status)) {
    throw new AxiError(
      `--active cannot be combined with terminal --status ${status}`,
      "VALIDATION_ERROR",
      ["paperless-axi task list --active", `paperless-axi task list --status ${status}`],
    );
  }

  const client = getClient();
  const query: Record<string, QueryValue> = {
    page_size: limit,
    ordering: "-date_created",
  };
  if (status) query.status = status;
  if (active) query.is_complete = "false";

  const page = await client.getPage<Record<string, unknown>>("/tasks/", query);
  if (page.items.length === 0) {
    return renderOutput([
      formatCountLine({ label: "tasks", count: 0, total: page.total }),
      renderHelp(
        active
          ? ["Run `paperless-axi task list` to see recent tasks"]
          : ["Run `paperless-axi doc upload <file>` to queue a consumption task"],
      ),
    ]);
  }

  const hints = ["Run `paperless-axi task list --active` to see only unfinished tasks"];
  if (page.total > page.items.length) {
    hints.push(`Run \`paperless-axi task list --limit <n>\` to see more than ${page.items.length}`);
  }
  return renderOutput([
    formatCountLine({ label: "tasks", count: page.items.length, total: page.total }),
    renderList("tasks", page.items, taskSchema),
    renderHelp(hints),
  ]);
}

export async function taskCommand(args: string[]): Promise<string> {
  const sub = args[0];
  if (sub === "--help" || sub === "-h" || sub === undefined) return TASK_HELP;
  if (sub !== "list") {
    throw new AxiError(`Unknown task subcommand: ${sub}`, "VALIDATION_ERROR", [
      "Available subcommands: list",
      "Run `paperless-axi task --help` for usage",
    ]);
  }
  const rest = args.slice(1);
  if (rest.includes("--help") || rest.includes("-h")) return TASK_HELP;
  rejectUnknownFlags(rest, TASK_FLAGS.list, "task", "list");
  return listTasks(rest);
}
