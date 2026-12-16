import { AxiError } from "../errors.js";
import type { PaperlessClient } from "../paperless.js";

interface NamedObject {
  id: number;
  name: string;
}

/**
 * Resolve a resource reference (numeric id or object name) to a Paperless id.
 * `path` is the API collection path, e.g. "tags".
 */
export async function resolveResourceId(
  client: PaperlessClient,
  path: string,
  value: string,
  label: string,
  command: string,
): Promise<number> {
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);

  const exact = await client.getPage<NamedObject>(`/${path}/`, {
    name__iexact: trimmed,
    page_size: 5,
  });
  if (exact.items.length === 1) return exact.items[0].id;
  if (exact.items.length > 1) {
    throw ambiguous(label, trimmed, exact.items, command);
  }

  const partial = await client.getPage<NamedObject>(`/${path}/`, {
    name__icontains: trimmed,
    page_size: 10,
  });
  if (partial.items.length === 1) return partial.items[0].id;
  if (partial.items.length > 1) {
    throw ambiguous(label, trimmed, partial.items, command);
  }

  throw new AxiError(
    `${label} not found: ${trimmed}`,
    "NOT_FOUND",
    [`Run \`paperless-axi ${command} list\` to see available ${label}s`],
  );
}

function ambiguous(
  label: string,
  value: string,
  matches: NamedObject[],
  command: string,
): AxiError {
  const names = matches
    .slice(0, 5)
    .map((m) => `${m.name} (${m.id})`)
    .join(", ");
  return new AxiError(
    `Ambiguous ${label} "${value}" matches: ${names}`,
    "VALIDATION_ERROR",
    [`Use the numeric id instead, e.g. ${matches[0].id}`, `paperless-axi ${command} list`],
  );
}

/** Best-effort id → name map for display; never throws. */
export async function lookupNames(
  client: PaperlessClient,
  path: string,
  ids: number[],
): Promise<Map<number, string>> {
  const unique = [...new Set(ids.filter((id) => Number.isInteger(id)))];
  const names = new Map<number, string>();
  if (unique.length === 0) return names;
  try {
    const page = await client.getPage<NamedObject>(`/${path}/`, {
      id__in: unique.join(","),
      page_size: unique.length,
    });
    for (const item of page.items) names.set(item.id, item.name);
  } catch {
    // Display names are best-effort; callers fall back to ids.
  }
  return names;
}

/** Best-effort single-resource name lookup; never throws. */
export async function lookupName(
  client: PaperlessClient,
  path: string,
  id: number | null | undefined,
): Promise<string | undefined> {
  if (id === null || id === undefined) return undefined;
  try {
    const item = await client.request<{ name?: string }>(`/${path}/${id}/`);
    return typeof item?.name === "string" ? item.name : undefined;
  } catch {
    return undefined;
  }
}

export function displayRef(
  id: number | null | undefined,
  name: string | undefined,
): string {
  if (id === null || id === undefined) return "none";
  return name ? `${name} (${id})` : String(id);
}
