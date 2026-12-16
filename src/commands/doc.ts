import { encode } from "@toon-format/toon";
import { writeFile } from "node:fs/promises";
import { access } from "node:fs/promises";
import { basename } from "node:path";
import {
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
  custom,
  field,
  formatCountLine,
  renderHelp,
  renderList,
  renderOutput,
  focusedSubHelp,
  truncateText,
  type FieldDef,
} from "../toon.js";
import { displayRef, lookupName, lookupNames, resolveResourceId } from "./resolve.js";

export const DOC_FLAGS: Record<string, readonly string[]> = {
  list: [
    "--limit",
    "--query",
    "--text",
    "--title",
    "--tag",
    "--correspondent",
    "--type",
    "--ordering",
    "--fields",
  ],
  view: ["--full"],
  content: ["--full", "--max-chars"],
  upload: [
    "--title",
    "--correspondent",
    "--type",
    "--tag",
    "--created",
    "--asn",
    "--storage-path",
  ],
  update: [
    "--title",
    "--created",
    "--asn",
    "--correspondent",
    "--clear-correspondent",
    "--type",
    "--clear-type",
    "--add-tag",
    "--remove-tag",
    "--set-tags",
  ],
  delete: [],
  download: ["-o", "--original"],
  notes: ["--full"],
  "add-note": ["--text"],
  "delete-note": ["--note-id"],
  metadata: [],
  history: ["--limit", "--full"],
  suggestions: [],
};

const DOC_USAGE: Record<string, string> = {
  list: "[query]",
  view: "<id>",
  content: "<id>",
  upload: "<file>",
  update: "<id>",
  delete: "<id>",
  download: "<id>",
  notes: "<id>",
  "add-note": "<id>",
  "delete-note": "<id>",
  metadata: "<id>",
  history: "<id>",
  suggestions: "<id>",
};

export const DOC_HELP = `usage: paperless-axi doc <subcommand> [args] [flags]
subcommands[13]:
  list [query], view <id>, content <id>, upload <file>, update <id>, delete <id>, download <id>, notes <id>, add-note <id>, delete-note <id>, metadata <id>, history <id>, suggestions <id>
flags{list}:
  --limit <n> (default 50), --query <text>, --text <words>, --title <text>, --tag <id|name> (repeatable), --correspondent <id|name>, --type <id|name>, --ordering <field> (default -created), --fields <a,b> (extra columns)
flags{view}:
  --full (do not truncate content)
flags{content}:
  --full, --max-chars <n> (default 1500)
flags{upload}:
  --title <text>, --correspondent <id|name>, --type <id|name>, --tag <id|name> (repeatable), --created <YYYY-MM-DD>, --asn <n>, --storage-path <id|name>
flags{update}:
  --title <text>, --created <YYYY-MM-DD>, --asn <n>, --correspondent <id|name>, --clear-correspondent, --type <id|name>, --clear-type, --add-tag <id|name> (repeatable), --remove-tag <id|name> (repeatable), --set-tags <id|name,...>
flags{delete}: (none)
flags{download}:
  -o <path> (default: server filename), --original (download original instead of archive)
flags{notes}:
  --full (do not truncate notes)
flags{add-note}:
  --text <text> (required)
flags{delete-note}:
  --note-id <n> (required)
flags{metadata}: (none)
flags{history}:
  --limit <n> (default 20), --full (do not truncate change details)
flags{suggestions}: (none)
examples:
  paperless-axi doc list --limit 10
  paperless-axi doc list --tag invoice --correspondent "ACME Corp"
  paperless-axi doc view 42
  paperless-axi doc content 42 --full
  paperless-axi doc upload ./scan.pdf --title "Invoice 2026-01" --tag invoice
  paperless-axi doc update 42 --add-tag filed --title "Renamed"
  paperless-axi doc download 42 -o ./invoice.pdf
  paperless-axi doc delete 42`;

interface DocumentRecord {
  id: number;
  title: string;
  content?: string;
  created?: string;
  added?: string;
  correspondent?: number | null;
  document_type?: number | null;
  tags?: number[];
  archive_serial_number?: number | null;
  page_count?: number | null;
  original_file_name?: string;
  [key: string]: unknown;
}

const BASE_DOC_SCHEMA: FieldDef[] = [
  field("id"),
  field("title"),
  field("created"),
  field("_correspondent", "correspondent"),
];

const EXTRA_FIELD_TRUNCATE = 200;

function unexpectedArgs(args: string[]): never {
  throw new AxiError(
    `unexpected argument: ${args[0]}`,
    "VALIDATION_ERROR",
    ["Run `paperless-axi doc --help` for usage"],
  );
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

function requireDocId(args: string[], usage: string): number {
  const raw = takePositional(args);
  if (raw === undefined) {
    throw new AxiError(`Missing document id: ${usage}`, "VALIDATION_ERROR", [
      "Run `paperless-axi doc list` to see document ids",
    ]);
  }
  return requireNumber(raw, "document");
}

async function resolveDocList(args: string[]): Promise<string> {
  const queryFlag = takeRequiredFlag(args, "--query");
  const textFlag = takeRequiredFlag(args, "--text");
  const titleFlag = takeRequiredFlag(args, "--title");
  const tagRefs = splitList(takeAllFlags(args, "--tag"));
  const correspondentRef = takeRequiredFlag(args, "--correspondent");
  const typeRef = takeRequiredFlag(args, "--type");
  const limit = parsePositiveInt(takeRequiredFlag(args, "--limit"), "--limit", 50);
  const ordering = takeRequiredFlag(args, "--ordering") ?? "-created";
  const fieldsRaw = takeRequiredFlag(args, "--fields");

  const searchTerm = takePositional(args);
  if (args.length > 0) unexpectedArgs(args);
  if (searchTerm && (queryFlag || textFlag || titleFlag)) {
    throw new AxiError(
      "Give the search either as a positional query or as a search flag, not both",
      "VALIDATION_ERROR",
      ["paperless-axi doc list invoice", "paperless-axi doc list --query invoice"],
    );
  }

  const client = getClient();
  const query: Record<string, QueryValue> = {
    page_size: limit,
    ordering,
  };
  if (searchTerm ?? queryFlag) query.query = searchTerm ?? queryFlag;
  if (textFlag) query.text = textFlag;
  if (titleFlag) query.title_search = titleFlag;

  if (tagRefs.length > 0) {
    const ids = await Promise.all(
      tagRefs.map((ref) => resolveResourceId(client, "tags", ref, "tag", "tag")),
    );
    query.tags__id__in = ids.join(",");
  }
  if (correspondentRef) {
    query.correspondent__id = await resolveResourceId(
      client,
      "correspondents",
      correspondentRef,
      "correspondent",
      "correspondent",
    );
  }
  if (typeRef) {
    query.document_type__id = await resolveResourceId(
      client,
      "document_types",
      typeRef,
      "document type",
      "type",
    );
  }

  const page = await client.getPage<DocumentRecord>("/documents/", query);
  const items = page.items;

  const hasFilters = Boolean(
    searchTerm || queryFlag || textFlag || titleFlag || tagRefs.length > 0 || correspondentRef || typeRef,
  );

  const filterParts: string[] = [];
  if (searchTerm ?? queryFlag) filterParts.push(`query=${JSON.stringify(searchTerm ?? queryFlag)}`);
  if (textFlag) filterParts.push(`text=${JSON.stringify(textFlag)}`);
  if (titleFlag) filterParts.push(`title=${JSON.stringify(titleFlag)}`);
  for (const ref of tagRefs) filterParts.push(`tag=${ref}`);
  if (correspondentRef) filterParts.push(`correspondent=${correspondentRef}`);
  if (typeRef) filterParts.push(`type=${typeRef}`);

  if (items.length === 0) {
    const countLine =
      filterParts.length > 0
        ? `${formatCountLine({ label: "documents", count: 0, total: page.total })} (filters: ${filterParts.join(", ")})`
        : formatCountLine({ label: "documents", count: 0, total: page.total });
    const hints = hasFilters
      ? ["Run `paperless-axi doc list` to see the most recent documents"]
      : ["Run `paperless-axi doc upload <file>` to add a document"];
    return renderOutput([countLine, renderHelp(hints)]);
  }

  const corrIds = items
    .map((item) => item.correspondent)
    .filter((id): id is number => typeof id === "number");
  const corrNames = await lookupNames(client, "correspondents", corrIds);

  const extraFields = fieldsRaw
    ? fieldsRaw
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean)
    : [];

  const schema: FieldDef[] = [...BASE_DOC_SCHEMA];
  const baseFieldNames = new Set(["id", "title", "created", "correspondent"]);
  for (const extra of extraFields) {
    if (baseFieldNames.has(extra)) continue;
    if (extra === "content") {
      schema.push(custom("content", (item) =>
        typeof item.content === "string"
          ? truncateText(item.content, EXTRA_FIELD_TRUNCATE).preview
          : null,
      ));
    } else {
      schema.push(field(extra));
    }
  }

  const rows = items.map((item) => ({
    ...item,
    _correspondent:
      item.correspondent === null || item.correspondent === undefined
        ? "none"
        : (corrNames.get(item.correspondent) ?? String(item.correspondent)),
  }));

  const hints = ["Run `paperless-axi doc view <id>` for details"];
  if (page.total > items.length) {
    const carried = filterParts.map((part) => {
      const eq = part.indexOf("=");
      return `--${part.slice(0, eq)} ${part.slice(eq + 1)}`;
    });
    const carriedArgs = carried.length > 0 ? ` ${carried.join(" ")}` : "";
    hints.push(
      `Run \`paperless-axi doc list --limit <n>${carriedArgs}\` to widen this past ${items.length} of ${page.total}`,
    );
  }

  return renderOutput([
    formatCountLine({ label: "documents", count: items.length, total: page.total }),
    renderList("documents", rows, schema),
    renderHelp(hints),
  ]);
}

async function docView(args: string[]): Promise<string> {
  const full = takeBoolFlag(args, "--full");
  const id = requireDocId(args, "paperless-axi doc view <id>");
  if (args.length > 0) unexpectedArgs(args);

  const client = getClient();
  const doc = await client.request<DocumentRecord>(`/documents/${id}/`);
  const [corrName, typeName, tagNames] = await Promise.all([
    lookupName(client, "correspondents", doc.correspondent),
    lookupName(client, "document_types", doc.document_type),
    lookupNames(client, "tags", doc.tags ?? []),
  ]);

  const tagLabel =
    (doc.tags ?? []).length > 0
      ? (doc.tags ?? []).map((tid) => displayRef(tid, tagNames.get(tid))).join(", ")
      : "none";

  const content = typeof doc.content === "string" ? doc.content : "";
  const limit = 800;
  const truncated = !full && content.length > limit;
  const preview = truncated ? content.slice(0, limit) : content;

  const detail = {
    doc: {
      id: doc.id,
      title: doc.title,
      created: doc.created ?? null,
      added: doc.added ?? null,
      correspondent: displayRef(doc.correspondent, corrName),
      type: displayRef(doc.document_type, typeName),
      tags: tagLabel,
      asn: doc.archive_serial_number ?? "none",
      pages: doc.page_count ?? "none",
      content: content.length === 0 ? "(empty)" : preview,
      ...(truncated
        ? { content_truncated: `${preview.length} of ${content.length} chars` }
        : {}),
    },
  };

  const blocks = [encode(detail)];
  if (truncated) {
    blocks.push(renderHelp([`Run \`paperless-axi doc content ${id} --full\` to see complete content`]));
  }
  return renderOutput(blocks);
}

async function docContent(args: string[]): Promise<string> {
  const full = takeBoolFlag(args, "--full");
  const maxChars = parsePositiveInt(
    takeRequiredFlag(args, "--max-chars"),
    "--max-chars",
    1500,
  );
  const id = requireDocId(args, "paperless-axi doc content <id>");
  if (args.length > 0) unexpectedArgs(args);

  const client = getClient();
  const doc = await client.request<DocumentRecord>(`/documents/${id}/`);
  const content = typeof doc.content === "string" ? doc.content : "";
  if (content.length === 0) {
    return renderOutput([
      encode({ doc: id, chars: 0, content: "(empty)" }),
      renderHelp([`Run \`paperless-axi doc metadata ${id}\` to inspect the file metadata`]),
    ]);
  }

  const truncated = !full && content.length > maxChars;
  const preview = truncated ? content.slice(0, maxChars) : content;
  const blocks = [
    encode({
      doc: id,
      chars: content.length,
      content: preview,
      ...(truncated ? { truncated: `${preview.length} of ${content.length} chars` } : {}),
    }),
  ];
  if (truncated) {
    blocks.push(renderHelp([`Run \`paperless-axi doc content ${id} --full\` to see complete content`]));
  }
  return renderOutput(blocks);
}

async function docUpload(args: string[]): Promise<string> {
  const title = takeRequiredFlag(args, "--title");
  const corrRef = takeRequiredFlag(args, "--correspondent");
  const typeRef = takeRequiredFlag(args, "--type");
  const tagRefs = splitList(takeAllFlags(args, "--tag"));
  const created = takeRequiredFlag(args, "--created");
  const asnRaw = takeRequiredFlag(args, "--asn");
  const storageRef = takeRequiredFlag(args, "--storage-path");

  const filePath = takePositional(args);
  if (filePath === undefined) {
    throw new AxiError("Missing file to upload: paperless-axi doc upload <file>", "VALIDATION_ERROR");
  }
  if (args.length > 0) unexpectedArgs(args);

  try {
    await access(filePath);
  } catch {
    throw new AxiError(`File not found: ${filePath}`, "VALIDATION_ERROR");
  }

  const client = getClient();
  const metadata: Parameters<PaperlessClient["uploadDocument"]>[1] = {};
  if (title) metadata.title = title;
  if (created) metadata.created = created;
  if (asnRaw !== undefined) metadata.archive_serial_number = requireNumber(asnRaw, "archive serial");
  if (corrRef) {
    metadata.correspondent = await resolveResourceId(
      client,
      "correspondents",
      corrRef,
      "correspondent",
      "correspondent",
    );
  }
  if (typeRef) {
    metadata.document_type = await resolveResourceId(
      client,
      "document_types",
      typeRef,
      "document type",
      "type",
    );
  }
  if (storageRef) {
    metadata.storage_path = await resolveResourceId(
      client,
      "storage_paths",
      storageRef,
      "storage path",
      "storage-path",
    );
  }
  if (tagRefs.length > 0) {
    metadata.tags = await Promise.all(
      tagRefs.map((ref) => resolveResourceId(client, "tags", ref, "tag", "tag")),
    );
  }

  const task = await client.uploadDocument(filePath, metadata);
  return renderOutput([
    encode({
      upload: {
        status: "queued",
        file: filePath,
        task,
      },
    }),
    renderHelp([
      "Run `paperless-axi task list` to watch consumption progress",
      "Run `paperless-axi doc list` to see the new document once consumed",
    ]),
  ]);
}

async function docUpdate(args: string[]): Promise<string> {
  const title = takeRequiredFlag(args, "--title");
  const created = takeRequiredFlag(args, "--created");
  const asnRaw = takeRequiredFlag(args, "--asn");
  const corrRef = takeRequiredFlag(args, "--correspondent");
  const clearCorr = takeBoolFlag(args, "--clear-correspondent");
  const typeRef = takeRequiredFlag(args, "--type");
  const clearType = takeBoolFlag(args, "--clear-type");
  const addTagRefs = splitList(takeAllFlags(args, "--add-tag"));
  const removeTagRefs = splitList(takeAllFlags(args, "--remove-tag"));
  const setTagRefs = splitList(takeAllFlags(args, "--set-tags"));

  const id = requireDocId(args, "paperless-axi doc update <id> [flags]");
  if (args.length > 0) unexpectedArgs(args);

  if (corrRef && clearCorr) {
    throw new AxiError("--correspondent and --clear-correspondent cannot be combined", "VALIDATION_ERROR");
  }
  if (typeRef && clearType) {
    throw new AxiError("--type and --clear-type cannot be combined", "VALIDATION_ERROR");
  }
  if (setTagRefs.length > 0 && (addTagRefs.length > 0 || removeTagRefs.length > 0)) {
    throw new AxiError(
      "--set-tags cannot be combined with --add-tag or --remove-tag",
      "VALIDATION_ERROR",
      ["paperless-axi doc update <id> --add-tag <tag> --remove-tag <tag>"],
    );
  }
  const hasChanges =
    title !== undefined ||
    created !== undefined ||
    asnRaw !== undefined ||
    Boolean(corrRef) ||
    clearCorr ||
    Boolean(typeRef) ||
    clearType ||
    addTagRefs.length > 0 ||
    removeTagRefs.length > 0 ||
    setTagRefs.length > 0;
  if (!hasChanges) {
    throw new AxiError("Nothing to update", "VALIDATION_ERROR", [
      "paperless-axi doc update <id> --title \"...\" [--add-tag <tag>]",
      "Run `paperless-axi doc update --help` for all flags",
    ]);
  }

  const client = getClient();
  const payload: Record<string, unknown> = {};
  const changes: string[] = [];

  if (title !== undefined) {
    payload.title = title;
    changes.push("title");
  }
  if (created !== undefined) {
    payload.created = created;
    changes.push("created");
  }
  if (asnRaw !== undefined) {
    payload.archive_serial_number = requireNumber(asnRaw, "archive serial");
    changes.push("asn");
  }
  if (corrRef || clearCorr) {
    payload.correspondent = clearCorr
      ? null
      : await resolveResourceId(client, "correspondents", corrRef as string, "correspondent", "correspondent");
    changes.push("correspondent");
  }
  if (typeRef || clearType) {
    payload.document_type = clearType
      ? null
      : await resolveResourceId(client, "document_types", typeRef as string, "document type", "type");
    changes.push("type");
  }

  if (addTagRefs.length > 0 || removeTagRefs.length > 0 || setTagRefs.length > 0) {
    const current = await client.request<DocumentRecord>(`/documents/${id}/`);
    const currentTags = current.tags ?? [];
    let nextTags: number[];
    if (setTagRefs.length > 0) {
      nextTags = await Promise.all(
        setTagRefs.map((ref) => resolveResourceId(client, "tags", ref, "tag", "tag")),
      );
    } else {
      const addIds = await Promise.all(
        addTagRefs.map((ref) => resolveResourceId(client, "tags", ref, "tag", "tag")),
      );
      const removeIds = await Promise.all(
        removeTagRefs.map((ref) => resolveResourceId(client, "tags", ref, "tag", "tag")),
      );
      const next = currentTags.filter((tagId) => !removeIds.includes(tagId));
      for (const tagId of addIds) {
        if (!next.includes(tagId)) next.push(tagId);
      }
      nextTags = next;
    }
    payload.tags = nextTags;
    changes.push("tags");
  }

  const updated = await client.request<DocumentRecord>(`/documents/${id}/`, {
    method: "PATCH",
    body: payload,
  });

  return renderOutput([
    encode({
      doc: {
        updated: updated?.id ?? id,
        fields: changes.join(","),
        title: updated?.title ?? title ?? null,
      },
    }),
    renderHelp([`Run \`paperless-axi doc view ${id}\` to verify`]),
  ]);
}

async function docDelete(args: string[]): Promise<string> {
  const id = requireDocId(args, "paperless-axi doc delete <id>");
  if (args.length > 0) unexpectedArgs(args);

  const client = getClient();
  try {
    await client.request(`/documents/${id}/`, { method: "DELETE" });
    return renderOutput([
      encode({ doc: { deleted: id } }),
      renderHelp([
        `Run \`paperless-axi trash list\` to check whether document ${id} is recoverable`,
      ]),
    ]);
  } catch (error: unknown) {
    if (error instanceof AxiError && error.code === "NOT_FOUND") {
      return renderOutput([
        encode({ doc: { deleted: id, status: "already deleted (no-op)" } }),
      ]);
    }
    throw error;
  }
}

async function docDownload(args: string[]): Promise<string> {
  const out = takeRequiredFlag(args, "-o");
  const original = takeBoolFlag(args, "--original");
  const id = requireDocId(args, "paperless-axi doc download <id> [-o <path>]");
  if (args.length > 0) unexpectedArgs(args);

  const client = getClient();
  const { bytes, filename } = await client.requestBinary(`/documents/${id}/download/`, {
    query: original ? { original: "true" } : undefined,
  });
  const target = out ?? basename(filename ?? `document-${id}`);
  try {
    // A server-supplied filename must not silently clobber an existing file.
    await writeFile(target, bytes, out === undefined ? { flag: "wx" } : undefined);
  } catch (error: unknown) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "EEXIST"
    ) {
      throw new AxiError(
        `File already exists: ${target}`,
        "VALIDATION_ERROR",
        [`Choose another path with -o <path>, e.g. paperless-axi doc download ${id} -o ./file.pdf`],
      );
    }
    throw error;
  }
  return encode({
    download: {
      doc: id,
      file: target,
      bytes: bytes.byteLength,
    },
  });
}

interface NoteRecord {
  id: number;
  note: string;
  created?: string;
  user?: { username?: string } | number | null;
}

async function notesArray(client: PaperlessClient, id: number): Promise<NoteRecord[]> {
  const data = await client.request<unknown>(`/documents/${id}/notes/`);
  if (Array.isArray(data)) return data as NoteRecord[];
  if (data && typeof data === "object" && "results" in data) {
    const results = (data as { results?: unknown }).results;
    return Array.isArray(results) ? (results as NoteRecord[]) : [];
  }
  return [];
}

const noteSchema = (full: boolean): FieldDef[] => [
  field("id"),
  full ? field("note") : custom("note", (item) =>
    typeof item.note === "string" ? truncateText(item.note, 160).preview : null,
  ),
  field("created"),
  custom("author", (item) => {
    const user = item.user;
    if (user && typeof user === "object" && typeof user.username === "string") {
      return user.username;
    }
    return user ?? null;
  }),
];

async function docNotes(args: string[]): Promise<string> {
  const full = takeBoolFlag(args, "--full");
  const id = requireDocId(args, "paperless-axi doc notes <id>");
  if (args.length > 0) unexpectedArgs(args);

  const notes = await notesArray(getClient(), id);
  if (notes.length === 0) {
    return renderOutput([
      formatCountLine({ label: "notes", count: 0 }),
      renderHelp([`Run \`paperless-axi doc add-note ${id} --text "..."\` to add one`]),
    ]);
  }
  const truncated = !full && notes.some((n) => typeof n.note === "string" && n.note.length > 160);
  const hints = truncated
    ? [`Run \`paperless-axi doc notes ${id} --full\` for complete notes`]
    : [];
  return renderOutput([
    formatCountLine({ label: "notes", count: notes.length }),
    renderList("notes", notes, noteSchema(full)),
    renderHelp(hints),
  ]);
}

async function docAddNote(args: string[]): Promise<string> {
  const text = takeRequiredFlag(args, "--text");
  const id = requireDocId(args, "paperless-axi doc add-note <id> --text \"...\"");
  if (args.length > 0) unexpectedArgs(args);
  if (!text) {
    throw new AxiError("--text is required", "VALIDATION_ERROR", [
      `paperless-axi doc add-note ${id} --text "..."`,
    ]);
  }

  const client = getClient();
  const result = await client.request<unknown>(`/documents/${id}/notes/`, {
    method: "POST",
    body: { note: text },
  });
  const notes = Array.isArray(result)
    ? (result as NoteRecord[])
    : result && typeof result === "object" && "results" in result
      ? ((result as { results?: NoteRecord[] }).results ?? [])
      : [];
  const created = [...notes].reverse().find((n) => n.note === text) ?? notes[notes.length - 1];

  return renderOutput([
    encode({
      note: {
        added: id,
        ...(created?.id !== undefined ? { id: created.id } : {}),
      },
    }),
    renderHelp([`Run \`paperless-axi doc notes ${id}\` to list notes`]),
  ]);
}

async function docDeleteNote(args: string[]): Promise<string> {
  const noteIdRaw = takeRequiredFlag(args, "--note-id");
  const id = requireDocId(args, "paperless-axi doc delete-note <id> --note-id <n>");
  if (args.length > 0) unexpectedArgs(args);
  if (noteIdRaw === undefined) {
    throw new AxiError("--note-id is required", "VALIDATION_ERROR", [
      `paperless-axi doc delete-note ${id} --note-id <n>`,
    ]);
  }
  const noteId = requireNumber(noteIdRaw, "note");

  const client = getClient();
  try {
    await client.request(`/documents/${id}/notes/`, {
      method: "DELETE",
      query: { id: noteId },
    });
    return renderOutput([
      encode({ note: { deleted: noteId, doc: id } }),
      renderHelp([`Run \`paperless-axi doc notes ${id}\` to list remaining notes`]),
    ]);
  } catch (error: unknown) {
    if (error instanceof AxiError && error.code === "NOT_FOUND") {
      return encode({ note: { deleted: noteId, doc: id, status: "already absent (no-op)" } });
    }
    throw error;
  }
}

async function docMetadata(args: string[]): Promise<string> {
  const id = requireDocId(args, "paperless-axi doc metadata <id>");
  if (args.length > 0) unexpectedArgs(args);

  const metadata = await getClient().request<unknown>(`/documents/${id}/metadata/`);
  return encode({ metadata });
}

async function docHistory(args: string[]): Promise<string> {
  const limit = parsePositiveInt(takeRequiredFlag(args, "--limit"), "--limit", 20);
  const full = takeBoolFlag(args, "--full");
  const id = requireDocId(args, "paperless-axi doc history <id>");
  if (args.length > 0) unexpectedArgs(args);

  const client = getClient();
  let entries: Record<string, unknown>[];
  let total = 0;
  try {
    const data = await client.request<unknown>(`/documents/${id}/history/`, {
      query: { page_size: limit },
    });
    if (Array.isArray(data)) {
      entries = data as Record<string, unknown>[];
      total = entries.length;
    } else if (data && typeof data === "object" && "results" in data) {
      const envelope = data as { results?: unknown; count?: unknown };
      entries = (envelope.results as Record<string, unknown>[]) ?? [];
      total = typeof envelope.count === "number" ? envelope.count : entries.length;
    } else {
      entries = [];
      total = 0;
    }
  } catch (error: unknown) {
    if (error instanceof AxiError && error.message.toLowerCase().includes("audit log is disabled")) {
      throw new AxiError(
        "Document history is unavailable because the Paperless audit log is disabled",
        "INVALID_REQUEST",
        ["Enable PAPERLESS_AUDIT_LOG_ENABLED on the Paperless server to use doc history"],
      );
    }
    throw error;
  }

  const items = entries.slice(0, limit);
  if (items.length === 0) {
    return renderOutput([
      formatCountLine({ label: "history entries", count: 0, total }),
      renderHelp([`Run \`paperless-axi doc view ${id}\` for document details`]),
    ]);
  }
  const schema: FieldDef[] = [
    field("timestamp"),
    field("action"),
    custom("actor", (item) => {
      const actor = item.actor;
      if (actor && typeof actor === "object" && typeof (actor as Record<string, unknown>).username === "string") {
        return (actor as Record<string, unknown>).username;
      }
      return actor ?? null;
    }),
    custom("changes", (item) => {
      const changes = item.changes;
      if (changes === null || changes === undefined) return null;
      const text = typeof changes === "string" ? changes : JSON.stringify(changes);
      if (full) return text;
      const { preview, totalChars, truncated } = truncateText(text, 160);
      return truncated ? `${preview}... (${preview.length} of ${totalChars} chars; use --full)` : preview;
    }),
  ];
  return renderOutput([
    formatCountLine({ label: "history entries", count: items.length, total }),
    renderList("history", items, schema),
  ]);
}

async function docSuggestions(args: string[]): Promise<string> {
  const id = requireDocId(args, "paperless-axi doc suggestions <id>");
  if (args.length > 0) unexpectedArgs(args);

  const suggestions = await getClient().request<unknown>(`/documents/${id}/suggestions/`);
  return renderOutput([
    encode({ suggestions }),
    renderHelp([`Run \`paperless-axi doc update ${id} --title "..." --add-tag <tag>\` to apply changes`]),
  ]);
}

export async function docCommand(args: string[]): Promise<string> {
  const sub = args[0];
  if (sub === "--help" || sub === "-h" || sub === undefined) return DOC_HELP;

  const known = DOC_FLAGS[sub];
  if (!known) {
    throw new AxiError(`Unknown doc subcommand: ${sub}`, "VALIDATION_ERROR", [
      "Available subcommands: list, view, content, upload, update, delete, download, notes, add-note, delete-note, metadata, history, suggestions",
      "Run `paperless-axi doc --help` for usage",
    ]);
  }

  const rest = args.slice(1);
  if (rest.includes("--help") || rest.includes("-h")) {
    return focusedSubHelp(DOC_HELP, "doc", sub, DOC_USAGE[sub] ?? "");
  }
  rejectUnknownFlags(rest, known, "doc", sub);

  switch (sub) {
    case "list":
      return resolveDocList(rest);
    case "view":
      return docView(rest);
    case "content":
      return docContent(rest);
    case "upload":
      return docUpload(rest);
    case "update":
      return docUpdate(rest);
    case "delete":
      return docDelete(rest);
    case "download":
      return docDownload(rest);
    case "notes":
      return docNotes(rest);
    case "add-note":
      return docAddNote(rest);
    case "delete-note":
      return docDeleteNote(rest);
    case "metadata":
      return docMetadata(rest);
    case "history":
      return docHistory(rest);
    case "suggestions":
      return docSuggestions(rest);
    default:
      throw new AxiError(`Unknown doc subcommand: ${sub}`, "VALIDATION_ERROR");
  }
}
