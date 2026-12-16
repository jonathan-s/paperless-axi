import { AxiError } from "./errors.js";
/**
 * Flag parsing and validation helpers adapted from gh-axi (MIT, Kun Chen).
 * See NOTICE.
 */
function flagEqualsPrefix(flag) {
    return `${flag}=`;
}
/** Get a flag's value from --flag value or --flag=value without modifying args. */
export function getFlag(args, name) {
    const equalsPrefix = flagEqualsPrefix(name);
    const end = args.indexOf("--");
    const limit = end === -1 ? args.length : end;
    for (let i = 0; i < limit; i++) {
        const arg = args[i];
        if (arg === name) {
            if (i + 1 >= limit)
                return undefined;
            return args[i + 1];
        }
        if (arg.startsWith(equalsPrefix)) {
            return arg.slice(equalsPrefix.length);
        }
    }
    return undefined;
}
/**
 * Check if a boolean flag is present and remove it from args. Value forms
 * (`--flag=true`) are rejected rather than silently ignored.
 */
export function takeBoolFlag(args, flag) {
    const end = args.indexOf("--");
    const limit = end === -1 ? args.length : end;
    for (let i = 0; i < limit; i++) {
        if (args[i].startsWith(`${flag}=`)) {
            throw new AxiError(`${flag} does not take a value, got "${args[i]}"`, "VALIDATION_ERROR");
        }
    }
    const idx = args.slice(0, limit).indexOf(flag);
    if (idx === -1)
        return false;
    args.splice(idx, 1);
    return true;
}
function requireFlagValue(value, flag) {
    if (value.trim() === "") {
        throw new AxiError(`${flag} requires a value`, "VALIDATION_ERROR");
    }
    return value;
}
/**
 * Remove a flag value from args, supporting --flag value and --flag=value.
 * Throws VALIDATION_ERROR when the flag is present with a missing or blank
 * value, when it is repeated, or when the next token is another flag (use
 * --flag=value for a dash-leading value). Scanning stops at `--`.
 */
export function takeRequiredFlag(args, flag) {
    const equalsPrefix = flagEqualsPrefix(flag);
    const end = args.indexOf("--");
    const limit = end === -1 ? args.length : end;
    const matches = [];
    for (let i = 0; i < limit; i++) {
        const arg = args[i];
        if (arg === flag || arg.startsWith(equalsPrefix))
            matches.push(i);
    }
    if (matches.length === 0)
        return undefined;
    if (matches.length > 1) {
        throw new AxiError(`${flag} may only be given once`, "VALIDATION_ERROR");
    }
    const i = matches[0];
    const arg = args[i];
    if (arg.startsWith(equalsPrefix)) {
        const value = requireFlagValue(arg.slice(equalsPrefix.length), flag);
        args.splice(i, 1);
        return value;
    }
    const next = args[i + 1];
    if (next === undefined || next.startsWith("-")) {
        throw new AxiError(`${flag} requires a value`, "VALIDATION_ERROR");
    }
    args.splice(i, 2);
    return requireFlagValue(next, flag);
}
function collectAllFlags(args, flag, consume) {
    const result = [];
    const equalsPrefix = flagEqualsPrefix(flag);
    let i = 0;
    for (;;) {
        const end = args.indexOf("--");
        const limit = end === -1 ? args.length : end;
        if (i >= limit)
            break;
        const arg = args[i];
        if (arg === flag) {
            const next = args[i + 1];
            if (next === undefined || next.startsWith("-")) {
                throw new AxiError(`${flag} requires a value`, "VALIDATION_ERROR");
            }
            result.push(requireFlagValue(next, flag));
            if (consume)
                args.splice(i, 2);
            else
                i += 2;
        }
        else if (arg.startsWith(equalsPrefix)) {
            result.push(requireFlagValue(arg.slice(equalsPrefix.length), flag));
            if (consume)
                args.splice(i, 1);
            else
                i++;
        }
        else {
            i++;
        }
    }
    return result;
}
/** Collect all values for a repeatable flag without modifying args. */
export function getAllFlags(args, flag) {
    return collectAllFlags(args, flag, false);
}
/** Like getAllFlags, but removes every occurrence from args. */
export function takeAllFlags(args, flag) {
    return collectAllFlags(args, flag, true);
}
/** Remove and return the first positional argument, honoring a `--` separator. */
export function takePositional(args) {
    const sep = args.indexOf("--");
    const limit = sep === -1 ? args.length : sep;
    for (let i = 0; i < limit; i++) {
        if (!args[i].startsWith("-")) {
            const [value] = args.splice(i, 1);
            return value;
        }
    }
    if (sep !== -1 && sep + 1 < args.length) {
        const [value] = args.splice(sep + 1, 1);
        if (sep + 1 >= args.length) {
            // No tokens left after `--`; drop the separator itself.
            args.splice(sep, 1);
        }
        return value;
    }
    return undefined;
}
/** Parse and validate a required numeric argument. */
export function requireNumber(raw, label) {
    if (raw === undefined || raw === "") {
        throw new AxiError(`Missing ${label} number`, "VALIDATION_ERROR");
    }
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0) {
        throw new AxiError(`Invalid ${label} number: ${raw}`, "VALIDATION_ERROR");
    }
    return n;
}
export function parseJsonValue(raw, flag) {
    try {
        return JSON.parse(raw);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new AxiError(`${flag} requires valid JSON: ${message}`, "VALIDATION_ERROR");
    }
}
const RENAMED_FLAG_HINTS = {
    "--status": "--status applies to `task list`; for documents use --tag, --correspondent, --type or --query",
    "--json": "use --fields on `doc list`; --json is accepted on resource create/update only",
};
/**
 * Reject flags in `args` that are not listed in `known`. Positionals and
 * `--help`/`-h` always pass; `--` ends flag scanning. Value forms
 * (`--flag=v`) are matched by flag name only. Throws VALIDATION_ERROR listing
 * every offending flag plus the command's valid flags for one-turn correction.
 */
export function rejectUnknownFlags(args, known, command, sub) {
    const knownSet = new Set(known);
    const unknown = [];
    for (let i = 0; i < args.length; i++) {
        const tok = args[i];
        if (tok === "--")
            break;
        if (tok === "-" || !tok.startsWith("-"))
            continue;
        const name = tok.split("=", 1)[0];
        if (name === "--help" || name === "-h")
            continue;
        if (knownSet.has(name))
            continue;
        if (!unknown.includes(name))
            unknown.push(name);
    }
    if (unknown.length === 0)
        return;
    const list = unknown.join(", ");
    const valid = [...known].sort().join(", ");
    const renamed = unknown
        .map((name) => RENAMED_FLAG_HINTS[name])
        .filter((hint) => Boolean(hint));
    throw new AxiError(`unknown flag${unknown.length > 1 ? "s" : ""} for paperless-axi ${command} ${sub}: ${list}`, "VALIDATION_ERROR", [
        ...renamed,
        `valid flags for \`paperless-axi ${command} ${sub}\`: ${valid || "none"} (--help always allowed)`,
        `paperless-axi ${command} ${sub} --help`,
    ]);
}
//# sourceMappingURL=args.js.map