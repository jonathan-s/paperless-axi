import { AxiError } from "../errors.js";
/**
 * Resolve a resource reference (numeric id or object name) to a Paperless id.
 * `path` is the API collection path, e.g. "tags".
 */
export async function resolveResourceId(client, path, value, label, command) {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed))
        return Number(trimmed);
    const exact = await client.getPage(`/${path}/`, {
        name__iexact: trimmed,
        page_size: 5,
    });
    if (exact.items.length === 1)
        return exact.items[0].id;
    if (exact.items.length > 1) {
        throw ambiguous(label, trimmed, exact.items, command);
    }
    const partial = await client.getPage(`/${path}/`, {
        name__icontains: trimmed,
        page_size: 10,
    });
    if (partial.items.length === 1)
        return partial.items[0].id;
    if (partial.items.length > 1) {
        throw ambiguous(label, trimmed, partial.items, command);
    }
    throw new AxiError(`${label} not found: ${trimmed}`, "NOT_FOUND", [`Run \`paperless-axi ${command} list\` to see available ${label}s`]);
}
function ambiguous(label, value, matches, command) {
    const names = matches
        .slice(0, 5)
        .map((m) => `${m.name} (${m.id})`)
        .join(", ");
    return new AxiError(`Ambiguous ${label} "${value}" matches: ${names}`, "VALIDATION_ERROR", [`Use the numeric id instead, e.g. ${matches[0].id}`, `paperless-axi ${command} list`]);
}
/** Best-effort id → name map for display; never throws. */
export async function lookupNames(client, path, ids) {
    const unique = [...new Set(ids.filter((id) => Number.isInteger(id)))];
    const names = new Map();
    if (unique.length === 0)
        return names;
    try {
        const page = await client.getPage(`/${path}/`, {
            id__in: unique.join(","),
            page_size: unique.length,
        });
        for (const item of page.items)
            names.set(item.id, item.name);
    }
    catch {
        // Display names are best-effort; callers fall back to ids.
    }
    return names;
}
/** Best-effort single-resource name lookup; never throws. */
export async function lookupName(client, path, id) {
    if (id === null || id === undefined)
        return undefined;
    try {
        const item = await client.request(`/${path}/${id}/`);
        return typeof item?.name === "string" ? item.name : undefined;
    }
    catch {
        return undefined;
    }
}
export function displayRef(id, name) {
    if (id === null || id === undefined)
        return "none";
    return name ? `${name} (${id})` : String(id);
}
//# sourceMappingURL=resolve.js.map