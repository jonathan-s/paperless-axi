import { AxiError } from "./errors.js";

/**
 * Flag parsing and validation helpers adapted from gh-axi (MIT, Kun Chen).
 * See NOTICE.
 */

function flagEqualsPrefix(flag: string): string {
  return `${flag}=`;
}

/** Get a flag's value from --flag value or --flag=value without modifying args. */
export function getFlag(args: string[], name: string): string | undefined {
  const equalsPrefix = flagEqualsPrefix(name);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === name) {
      if (i + 1 >= args.length) return undefined;
      return args[i + 1];
    }
    if (arg.startsWith(equalsPrefix)) {
      return arg.slice(equalsPrefix.length);
    }
  }
  return undefined;
}

/** Get a flag's value and remove it from args. */
export function takeFlag(args: string[], flag: string): string | undefined {
  const equalsPrefix = flagEqualsPrefix(flag);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === flag) {
      const val = args[i + 1];
      args.splice(i, 2);
      return val;
    }
    if (arg.startsWith(equalsPrefix)) {
      const val = arg.slice(equalsPrefix.length);
      args.splice(i, 1);
      return val;
    }
  }
  return undefined;
}

/** Check if a boolean flag is present. */
export function hasFlag(args: string[], flag: string): boolean {
  return args.includes(flag);
}

/**
 * Check if a boolean flag is present and remove it from args. Value forms
 * (`--flag=true`) are rejected rather than silently ignored.
 */
export function takeBoolFlag(args: string[], flag: string): boolean {
  const eq = args.findIndex((a) => a.startsWith(`${flag}=`));
  if (eq !== -1) {
    throw new AxiError(
      `${flag} does not take a value, got "${args[eq]}"`,
      "VALIDATION_ERROR",
    );
  }
  const idx = args.indexOf(flag);
  if (idx === -1) return false;
  args.splice(idx, 1);
  return true;
}

function requireFlagValue(value: string, flag: string): string {
  if (value.trim() === "") {
    throw new AxiError(`${flag} requires a value`, "VALIDATION_ERROR");
  }
  return value;
}

/**
 * Like takeFlag, but throws VALIDATION_ERROR when the flag is present with a
 * missing or blank value. A following option token (`--source --push`) is
 * treated as a missing value, not consumed as one; use `--flag=value` for a
 * dash-leading value.
 */
export function takeRequiredFlag(args: string[], flag: string): string | undefined {
  const equalsPrefix = flagEqualsPrefix(flag);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === flag) {
      const val = args[i + 1];
      if (val === undefined || val.startsWith("-")) {
        throw new AxiError(`${flag} requires a value`, "VALIDATION_ERROR");
      }
      args.splice(i, 2);
      return requireFlagValue(val, flag);
    }
    if (arg.startsWith(equalsPrefix)) {
      args.splice(i, 1);
      return requireFlagValue(arg.slice(equalsPrefix.length), flag);
    }
  }
  return undefined;
}

/** Like takeRequiredFlag, but leaves args unchanged. */
export function getRequiredFlag(args: string[], flag: string): string | undefined {
  return takeRequiredFlag([...args], flag);
}

function collectAllFlags(
  args: string[],
  flag: string,
  consume: boolean,
): string[] {
  const result: string[] = [];
  const equalsPrefix = flagEqualsPrefix(flag);
  let i = 0;
  while (i < args.length) {
    const arg = args[i];
    if (arg === flag) {
      const next = args[i + 1];
      if (next === undefined || next.startsWith("-")) {
        throw new AxiError(`${flag} requires a value`, "VALIDATION_ERROR");
      }
      result.push(requireFlagValue(next, flag));
      if (consume) args.splice(i, 2);
      else i += 2;
    } else if (arg.startsWith(equalsPrefix)) {
      result.push(requireFlagValue(arg.slice(equalsPrefix.length), flag));
      if (consume) args.splice(i, 1);
      else i++;
    } else {
      i++;
    }
  }
  return result;
}

/** Collect all values for a repeatable flag without modifying args. */
export function getAllFlags(args: string[], flag: string): string[] {
  return collectAllFlags(args, flag, false);
}

/** Like getAllFlags, but removes every occurrence from args. */
export function takeAllFlags(args: string[], flag: string): string[] {
  return collectAllFlags(args, flag, true);
}

/** Get the first positional arg (non-flag) starting from startIndex. */
export function getPositional(args: string[], startIndex = 0): string | undefined {
  for (let i = startIndex; i < args.length; i++) {
    if (!args[i].startsWith("-")) return args[i];
  }
  return undefined;
}

/** Remove and return the first positional argument. */
export function takePositional(args: string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith("-")) {
      const [value] = args.splice(i, 1);
      return value;
    }
  }
  return undefined;
}

/** Parse and validate a required numeric argument. */
export function requireNumber(raw: string | undefined, label: string): number {
  if (raw === undefined || raw === "") {
    throw new AxiError(`Missing ${label} number`, "VALIDATION_ERROR");
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) {
    throw new AxiError(`Invalid ${label} number: ${raw}`, "VALIDATION_ERROR");
  }
  return n;
}

/** Find the first numeric positional arg, remove it, and return it as a number. */
export function takeNumber(args: string[], label: string): number {
  const raw = args.find((a) => /^\d+$/.test(a));
  if (!raw) throw new AxiError(`Missing ${label} number`, "VALIDATION_ERROR");
  args.splice(args.indexOf(raw), 1);
  return Number(raw);
}

export function parseIntFlag(raw: string, flag: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n)) {
    throw new AxiError(`${flag} requires an integer, got "${raw}"`, "VALIDATION_ERROR");
  }
  return n;
}

export function parseJsonValue(raw: string, flag: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new AxiError(`${flag} requires valid JSON: ${message}`, "VALIDATION_ERROR");
  }
}

export function readJsonSource(raw: string, flag: string): unknown {
  return parseJsonValue(raw, flag);
}

/**
 * Reject flags in `args` that are not listed in `known`. Positionals and
 * `--help`/`-h` always pass; `--` ends flag scanning. Value forms
 * (`--flag=v`) are matched by flag name only. Throws VALIDATION_ERROR listing
 * every offending flag plus the command's valid flags for one-turn correction.
 */
export function rejectUnknownFlags(
  args: string[],
  known: readonly string[],
  command: string,
  sub: string,
): void {
  const knownSet = new Set(known);
  const unknown: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const tok = args[i];
    if (tok === "--") break;
    if (tok === "-" || !tok.startsWith("-")) continue;
    const name = tok.split("=", 1)[0];
    if (name === "--help" || name === "-h") continue;
    if (knownSet.has(name)) continue;
    if (!unknown.includes(name)) unknown.push(name);
  }
  if (unknown.length === 0) return;
  const list = unknown.join(", ");
  const valid = [...known].sort().join(", ");
  throw new AxiError(
    `unknown flag${unknown.length > 1 ? "s" : ""} for paperless-axi ${command} ${sub}: ${list}`,
    "VALIDATION_ERROR",
    [
      `valid flags for \`paperless-axi ${command} ${sub}\`: ${valid || "none"}`,
      `paperless-axi ${command} ${sub} --help`,
    ],
  );
}
