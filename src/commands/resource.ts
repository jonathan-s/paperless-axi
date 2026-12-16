import { encode } from "@toon-format/toon";
import {
  parseJsonValue,
  rejectUnknownFlags,
  requireNumber,
  takeAllFlags,
  takeBoolFlag,
  takePositional,
  takeRequiredFlag,
} from "../args.js";
import { AxiError } from "../errors.js";
import { getClient, type PaperlessClient, type QueryValue } from "../paperless.js";
import {
  focusedSubHelp,
  formatCountLine,
  renderDetail,
  renderHelp,
  renderList,
  renderOutput,
  type FieldDef,
} from "../toon.js";

export type ResourceFlagKind = "string" | "number" | "boolean" | "json" | "stringList";

export interface ResourceFlagDef {
  flag: string;
  field: string;
  kind: ResourceFlagKind;
  help: string;
  required?: boolean;
}

export interface ResourceDef {
  command: string;
  path: string;
  singular: string;
  plural: string;
  listSchema: FieldDef[];
  detailSchema?: FieldDef[];
  flags: ResourceFlagDef[];
  examples: string[];
}

const LIST_FLAGS = ["--limit", "--query", "--ordering"] as const;

export function resourceHelp(def: ResourceDef): string {
  const flagLines = def.flags.map((f) => f.help).join(", ");
  const createLines = [flagLines, "--json <json> (raw payload merged over flags)"]
    .filter(Boolean)
    .join(", ");
  return `usage: paperless-axi ${def.command} <subcommand> [args] [flags]
subcommands[5]:
  list, view <id>, create, update <id>, delete <id>
flags{list}:
  --limit <n> (default 100), --query <text> (name contains), --ordering <field> (default name)
flags{view}: (none)
flags{create}:
  ${createLines}
flags{update}:
  ${createLines}
flags{delete}: (none)
examples:
${def.examples.map((e) => `  ${e}`).join("\n")}`;
}

function subcommandFlags(def: ResourceDef, sub: string): readonly string[] {
  if (sub === "list") return LIST_FLAGS;
  if (sub === "create" || sub === "update") {
    return [...def.flags.map((f) => f.flag), "--json"];
  }
  return [];
}

function parsePositiveInt(raw: string | undefined, flag: string, fallback: number): number {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AxiError(`${flag} requires a positive integer, got "${raw}"`, "VALIDATION_ERROR");
  }
  return n;
}

function splitList(values: string[]): string[] {
  return values
    .flatMap((v) => v.split(","))
    .map((v) => v.trim())
    .filter(Boolean);
}

function parsePayload(
  def: ResourceDef,
  args: string[],
): { payload: Record<string, unknown>; changed: string[] } {
  const payload: Record<string, unknown> = {};
  const changed: string[] = [];

  // --json is the raw escape hatch; explicit flags override it.
  const jsonRaw = takeRequiredFlag(args, "--json");
  if (jsonRaw !== undefined) {
    const parsed = parseJsonValue(jsonRaw, "--json");
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new AxiError("--json must be a JSON object", "VALIDATION_ERROR", [
        `paperless-axi ${def.command} create --json '{"name":"..."}'`,
      ]);
    }
    Object.assign(payload, parsed);
    changed.push(...Object.keys(parsed as Record<string, unknown>));
  }

  for (const flagDef of def.flags) {
    switch (flagDef.kind) {
      case "boolean": {
        if (takeBoolFlag(args, flagDef.flag)) {
          payload[flagDef.field] = true;
          changed.push(flagDef.field);
        }
        break;
      }
      case "string": {
        const value = takeRequiredFlag(args, flagDef.flag);
        if (value !== undefined) {
          payload[flagDef.field] = value;
          changed.push(flagDef.field);
        }
        break;
      }
      case "number": {
        const value = takeRequiredFlag(args, flagDef.flag);
        if (value !== undefined) {
          const n = Number(value);
          if (!Number.isFinite(n)) {
            throw new AxiError(
              `${flagDef.flag} requires a number, got "${value}"`,
              "VALIDATION_ERROR",
            );
          }
          payload[flagDef.field] = n;
          changed.push(flagDef.field);
        }
        break;
      }
      case "json": {
        const value = takeRequiredFlag(args, flagDef.flag);
        if (value !== undefined) {
          payload[flagDef.field] = parseJsonValue(value, flagDef.flag);
          changed.push(flagDef.field);
        }
        break;
      }
      case "stringList": {
        const values = takeAllFlags(args, flagDef.flag);
        if (values.length > 0) {
          payload[flagDef.field] = splitList(values);
          changed.push(flagDef.field);
        }
        break;
      }
    }
  }

  return { payload, changed };
}

function requireId(def: ResourceDef, args: string[]): number {
  const raw = takePositional(args);
  if (raw === undefined) {
    throw new AxiError(
      `Missing ${def.singular} id: paperless-axi ${def.command} view <id>`,
      "VALIDATION_ERROR",
      [`Run \`paperless-axi ${def.command} list\` to see ids`],
    );
  }
  return requireNumber(raw, def.singular);
}

function unexpectedArgs(def: ResourceDef, args: string[]): never {
  throw new AxiError(`unexpected argument: ${args[0]}`, "VALIDATION_ERROR", [
    `Run \`paperless-axi ${def.command} --help\` for usage`,
  ]);
}

async function listResource(client: PaperlessClient, def: ResourceDef, args: string[]): Promise<string> {
  const limit = parsePositiveInt(takeRequiredFlag(args, "--limit"), "--limit", 100);
  const queryText = takeRequiredFlag(args, "--query");
  const ordering = takeRequiredFlag(args, "--ordering") ?? "name";
  if (args.length > 0) unexpectedArgs(def, args);

  const query: Record<string, QueryValue> = { page_size: limit, ordering };
  if (queryText) query.name__icontains = queryText;

  const page = await client.getPage<Record<string, unknown>>(`/${def.path}/`, query);
  if (page.items.length === 0) {
    const hints = queryText
      ? [`Run \`paperless-axi ${def.command} list\` without --query to see all ${def.plural}`]
      : [`Run \`paperless-axi ${def.command} create --name "..."\` to add one`];
    return renderOutput([
      formatCountLine({ label: def.plural, count: 0, total: page.total }),
      renderHelp(hints),
    ]);
  }

  const hints = [`Run \`paperless-axi ${def.command} view <id>\` for details`];
  if (page.total > page.items.length) {
    hints.push(`Run \`paperless-axi ${def.command} list --limit <n>\` to see more`);
  }
  return renderOutput([
    formatCountLine({ label: def.plural, count: page.items.length, total: page.total }),
    renderList(def.plural, page.items, def.listSchema),
    renderHelp(hints),
  ]);
}

async function viewResource(client: PaperlessClient, def: ResourceDef, args: string[]): Promise<string> {
  const id = requireId(def, args);
  if (args.length > 0) unexpectedArgs(def, args);
  const item = await client.request<Record<string, unknown>>(`/${def.path}/${id}/`);
  return renderDetail(def.singular, item, def.detailSchema ?? def.listSchema);
}

async function createResource(client: PaperlessClient, def: ResourceDef, args: string[]): Promise<string> {
  const { payload } = parsePayload(def, args);
  if (args.length > 0) unexpectedArgs(def, args);

  const missing = def.flags
    .filter((f) => f.required && (payload[f.field] === undefined || payload[f.field] === null))
    .map((f) => f.flag);
  if (missing.length > 0) {
    throw new AxiError(
      `Missing required flag${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}`,
      "VALIDATION_ERROR",
      [
        `paperless-axi ${def.command} create --name "..."`,
        `Run \`paperless-axi ${def.command} create --help\` for all flags`,
      ],
    );
  }

  const created = await client.request<Record<string, unknown>>(`/${def.path}/`, {
    method: "POST",
    body: payload,
  });
  const id = created && typeof created.id === "number" ? created.id : null;
  const name =
    created && typeof created.name === "string"
      ? created.name
      : typeof payload.name === "string"
        ? payload.name
        : null;

  return renderOutput([
    encode({
      [def.singular]: {
        created: id ?? "ok",
        ...(name ? { name } : {}),
      },
    }),
    renderHelp([
      id !== null ? `Run \`paperless-axi ${def.command} view ${id}\` to verify` : `Run \`paperless-axi ${def.command} list\``,
    ]),
  ]);
}

async function updateResource(client: PaperlessClient, def: ResourceDef, args: string[]): Promise<string> {
  const { payload, changed } = parsePayload(def, args);
  const id = requireId(def, args);
  if (args.length > 0) unexpectedArgs(def, args);

  if (changed.length === 0) {
    throw new AxiError("Nothing to update", "VALIDATION_ERROR", [
      `paperless-axi ${def.command} update ${id} --name "..."`,
      `Run \`paperless-axi ${def.command} update --help\` for all flags`,
    ]);
  }

  const updated = await client.request<Record<string, unknown>>(`/${def.path}/${id}/`, {
    method: "PATCH",
    body: payload,
  });
  return renderOutput([
    encode({
      [def.singular]: {
        updated: (updated && typeof updated.id === "number" ? updated.id : id),
        fields: [...new Set(changed)].join(","),
      },
    }),
    renderHelp([`Run \`paperless-axi ${def.command} view ${id}\` to verify`]),
  ]);
}

async function deleteResource(client: PaperlessClient, def: ResourceDef, args: string[]): Promise<string> {
  const id = requireId(def, args);
  if (args.length > 0) unexpectedArgs(def, args);

  try {
    await client.request(`/${def.path}/${id}/`, { method: "DELETE" });
    return renderOutput([
      encode({ [def.singular]: { deleted: id } }),
      renderHelp([`Run \`paperless-axi ${def.command} list\` to see remaining ${def.plural}`]),
    ]);
  } catch (error: unknown) {
    if (error instanceof AxiError && error.code === "NOT_FOUND") {
      return encode({ [def.singular]: { deleted: id, status: "already absent (no-op)" } });
    }
    throw error;
  }
}

export function createResourceCommand(
  def: ResourceDef,
): (args: string[]) => Promise<string> {
  const help = resourceHelp(def);
  return async (args: string[]): Promise<string> => {
    const sub = args[0];
    if (sub === "--help" || sub === "-h" || sub === undefined) return help;

    const known = ["list", "view", "create", "update", "delete"].includes(sub);
    if (!known) {
      throw new AxiError(`Unknown ${def.command} subcommand: ${sub}`, "VALIDATION_ERROR", [
        "Available subcommands: list, view, create, update, delete",
        `Run \`paperless-axi ${def.command} --help\` for usage`,
      ]);
    }

    const rest = args.slice(1);
    if (rest.includes("--help") || rest.includes("-h")) {
      const usageArgs = sub === "view" || sub === "update" || sub === "delete" ? "<id>" : "";
      return focusedSubHelp(help, def.command, sub, usageArgs);
    }
    rejectUnknownFlags(rest, subcommandFlags(def, sub), def.command, sub);

    const client = getClient();
    switch (sub) {
      case "list":
        return listResource(client, def, rest);
      case "view":
        return viewResource(client, def, rest);
      case "create":
        return createResource(client, def, rest);
      case "update":
        return updateResource(client, def, rest);
      default:
        return deleteResource(client, def, rest);
    }
  };
}
