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
import { getClient, type QueryValue } from "../paperless.js";
import {
  field,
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
  /** Field used for --query and default ordering; null when the resource has no name field. */
  nameField?: string | null;
}

const LIST_FLAGS = ["--limit", "--query", "--ordering", "--fields"] as const;

export function resourceHelp(def: ResourceDef): string {
  const flagLines = def.flags.map((f) => f.help).join(", ");
  const createLines = [flagLines, "--json <json> (raw payload; explicit flags override it)"]
    .filter(Boolean)
    .join(", ");
  const nameField = def.nameField === undefined ? "name" : def.nameField;
  const queryHelp = nameField
    ? `${nameField} contains`
    : "unsupported for this resource";
  const orderingDefault = nameField ?? "-created";
  return `usage: paperless-axi ${def.command} <subcommand> [args] [flags]
subcommands[5]:
  list, view <id>, create, update <id>, delete <id>
flags{list}:
  --limit <n> (default 100), --query <text> (${queryHelp}), --ordering <field> (default ${orderingDefault}), --fields <a,b> (extra columns)
flags{view}:
  --full (raw full payload instead of the minimal schema)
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
  if (sub === "view") return ["--full"];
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
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
      payload[key] = value;
      changed.push(key);
    }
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
          if (!Number.isInteger(n) || n < 0) {
            throw new AxiError(
              `${flagDef.flag} requires a non-negative integer, got "${value}"`,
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

async function listResource(def: ResourceDef, args: string[]): Promise<string> {
  const limit = parsePositiveInt(takeRequiredFlag(args, "--limit"), "--limit", 100);
  const queryText = takeRequiredFlag(args, "--query");
  const ordering = takeRequiredFlag(args, "--ordering");
  const fieldsRaw = takeRequiredFlag(args, "--fields");
  if (args.length > 0) unexpectedArgs(def, args);

  const nameField = def.nameField === undefined ? "name" : def.nameField;
  if (queryText && !nameField) {
    throw new AxiError(
      `${def.command} has no name field to filter with --query`,
      "VALIDATION_ERROR",
      [`paperless-axi ${def.command} list`],
    );
  }
  const effectiveOrdering = ordering ?? nameField ?? "-created";

  const query: Record<string, QueryValue> = { page_size: limit, ordering: effectiveOrdering };
  if (queryText && nameField) query[`${nameField}__icontains`] = queryText;

  const client = getClient();
  const page = await client.getPage<Record<string, unknown>>(`/${def.path}/`, query);
  if (page.items.length === 0) {
    const filterSuffix = queryText ? ` (filters: query=${JSON.stringify(queryText)})` : "";
    const hints = queryText
      ? [`Run \`paperless-axi ${def.command} list\` without --query to see all ${def.plural}`]
      : [`Run \`paperless-axi ${def.command} create --name "..."\` to add one`];
    return renderOutput([
      `${formatCountLine({ label: def.plural, count: 0, total: page.total })}${filterSuffix}`,
      renderHelp(hints),
    ]);
  }

  const schema: FieldDef[] = [...def.listSchema];
  if (fieldsRaw) {
    for (const extra of fieldsRaw.split(",").map((f) => f.trim()).filter(Boolean)) {
      if (!schema.some((defn) => "key" in defn && defn.key === extra)) {
        schema.push(field(extra));
      }
    }
  }

  const hints = [`Run \`paperless-axi ${def.command} view <id>\` for details`];
  if (page.total > page.items.length) {
    const carried = queryText ? ` --query ${JSON.stringify(queryText)}` : "";
    hints.push(
      `Run \`paperless-axi ${def.command} list --limit <n>${carried}\` to see more than ${page.items.length}`,
    );
  }
  return renderOutput([
    formatCountLine({ label: def.plural, count: page.items.length, total: page.total }),
    renderList(def.plural, page.items, schema),
    renderHelp(hints),
  ]);
}

async function viewResource(def: ResourceDef, args: string[]): Promise<string> {
  const full = takeBoolFlag(args, "--full");
  const id = requireId(def, args);
  if (args.length > 0) unexpectedArgs(def, args);
  const item = await getClient().request<Record<string, unknown>>(`/${def.path}/${id}/`);
  if (full) return encode({ [def.singular]: item });
  return renderDetail(def.singular, item, def.detailSchema ?? def.listSchema);
}

async function createResource(def: ResourceDef, args: string[]): Promise<string> {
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

  const created = await getClient().request<Record<string, unknown>>(`/${def.path}/`, {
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

async function updateResource(def: ResourceDef, args: string[]): Promise<string> {
  const { payload, changed } = parsePayload(def, args);
  const id = requireId(def, args);
  if (args.length > 0) unexpectedArgs(def, args);

  if (changed.length === 0) {
    throw new AxiError("Nothing to update", "VALIDATION_ERROR", [
      `paperless-axi ${def.command} update ${id} --name "..."`,
      `Run \`paperless-axi ${def.command} update --help\` for all flags`,
    ]);
  }

  const updated = await getClient().request<Record<string, unknown>>(`/${def.path}/${id}/`, {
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

async function deleteResource(def: ResourceDef, args: string[]): Promise<string> {
  const id = requireId(def, args);
  if (args.length > 0) unexpectedArgs(def, args);

  try {
    await getClient().request(`/${def.path}/${id}/`, { method: "DELETE" });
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

    switch (sub) {
      case "list":
        return listResource(def, rest);
      case "view":
        return viewResource(def, rest);
      case "create":
        return createResource(def, rest);
      case "update":
        return updateResource(def, rest);
      default:
        return deleteResource(def, rest);
    }
  };
}
