import { encode } from "@toon-format/toon";
export function field(key, as) {
    return { type: "field", key, as };
}
export function pluck(key, subkey, as) {
    return { type: "pluck", key, subkey, as };
}
export function joinArray(key, subkey, as, empty = "none") {
    return { type: "joinArray", key, subkey, as, empty };
}
export function relativeTime(key, as) {
    return { type: "relativeTime", key, as };
}
export function boolYesNo(key, as) {
    return { type: "boolYesNo", key, as };
}
export function mapEnum(key, map, fallback, as) {
    return { type: "mapEnum", key, map, fallback, as };
}
export function lower(key, as) {
    return { type: "lower", key, as };
}
export function truncate(key, limit, as) {
    return { type: "truncate", key, limit, as };
}
export function custom(as, fn) {
    return { type: "custom", as, fn };
}
export const DEFAULT_TRUNCATE_CHARS = 120;
export function truncateText(text, limit = DEFAULT_TRUNCATE_CHARS) {
    const totalChars = text.length;
    if (totalChars <= limit) {
        return { preview: text, totalChars, truncated: false };
    }
    return { preview: text.slice(0, limit), totalChars, truncated: true };
}
export function extract(item, schema) {
    const result = {};
    for (const def of schema) {
        const outputKey = def.as ?? ("key" in def ? def.key : def.as);
        switch (def.type) {
            case "field":
                result[outputKey] = item[def.key] ?? null;
                break;
            case "pluck":
                result[outputKey] =
                    item[def.key]?.[def.subkey] ?? null;
                break;
            case "joinArray": {
                const arr = item[def.key];
                if (Array.isArray(arr) && arr.length > 0) {
                    result[outputKey] = arr
                        .map((x) => typeof x === "string" ? x : String(x[def.subkey]))
                        .join(",");
                }
                else {
                    result[outputKey] = def.empty ?? "none";
                }
                break;
            }
            case "relativeTime":
                result[outputKey] = formatRelativeTime(item[def.key]);
                break;
            case "boolYesNo": {
                const val = item[def.key];
                result[outputKey] = val === undefined || val === null ? null : val ? "yes" : "no";
                break;
            }
            case "mapEnum": {
                const val = item[def.key];
                if (typeof val === "string" && val !== "" && val in def.map) {
                    result[outputKey] = def.map[val];
                }
                else {
                    result[outputKey] = def.fallback ?? val ?? "none";
                }
                break;
            }
            case "lower":
                result[outputKey] =
                    typeof item[def.key] === "string"
                        ? item[def.key].toLowerCase()
                        : item[def.key];
                break;
            case "truncate": {
                const raw = item[def.key];
                if (typeof raw === "string") {
                    result[outputKey] = truncateText(raw, def.limit).preview;
                }
                else {
                    result[outputKey] = raw ?? null;
                }
                break;
            }
            case "custom":
                result[outputKey] = def.fn(item);
                break;
            default: {
                const _exhaustive = def;
                throw new Error(`Unknown field type: ${_exhaustive.type}`);
            }
        }
    }
    return result;
}
/** Render a labeled list of items as TOON. */
export function renderList(label, items, schema) {
    const extracted = items.map((item) => extract(item, schema));
    return encode({ [label]: extracted });
}
/** Render a single labeled detail object as TOON. */
export function renderDetail(label, item, schema) {
    const extracted = extract(item, schema);
    return encode({ [label]: extracted });
}
/** Render help suggestions (manual formatting — encode() inlines primitive arrays). */
export function renderHelp(lines) {
    const filtered = lines.filter(Boolean);
    if (filtered.length === 0)
        return "";
    const indented = filtered.map((l) => `  ${l}`).join("\n");
    return `help[${filtered.length}]:\n${indented}`;
}
/** Render an error in TOON format. */
export function renderError(message, code, suggestions = []) {
    const blocks = [encode({ error: message, code })];
    if (suggestions.length > 0) {
        blocks.push(renderHelp(suggestions));
    }
    return blocks.join("\n");
}
/** Combine multiple TOON blocks into a single output string. */
export function renderOutput(blocks) {
    return blocks.filter(Boolean).join("\n");
}
/** A definitive or partial count line for list outputs. */
export function formatCountLine(options) {
    const { label, count, total } = options;
    if (count === 0) {
        return `${label}: 0 found`;
    }
    if (total !== undefined && total > count) {
        return `${label}: ${count} of ${total} total`;
    }
    return `${label}: ${count}`;
}
function formatRelativeTime(iso) {
    if (!iso)
        return "unknown";
    const then = new Date(iso).getTime();
    if (Number.isNaN(then))
        return "unknown";
    const diffMs = Math.max(0, Date.now() - then);
    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 60)
        return "just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60)
        return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24)
        return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 30)
        return `${diffDay}d ago`;
    const diffMon = Math.floor(diffDay / 30);
    if (diffMon < 12)
        return `${diffMon}mo ago`;
    return `${Math.floor(diffMon / 12)}y ago`;
}
/** Extract one subcommand's flag block from a full command help text. */
export function focusedSubHelp(fullHelp, command, sub, usageArgs = "") {
    const lines = fullHelp.split("\n");
    const start = lines.findIndex((line) => line.startsWith(`flags{${sub}}:`));
    const flagLines = [];
    if (start !== -1) {
        for (let i = start; i < lines.length; i++) {
            const line = lines[i];
            if (i > start && !line.startsWith(" "))
                break;
            flagLines.push(line);
        }
    }
    const usageSuffix = usageArgs ? ` ${usageArgs}` : "";
    return [
        `usage: paperless-axi ${command} ${sub}${usageSuffix} [flags]`,
        ...(flagLines.length > 0 ? flagLines : ["flags: (none)"]),
        `Run \`paperless-axi ${command} --help\` for all subcommands`,
    ].join("\n");
}
//# sourceMappingURL=toon.js.map