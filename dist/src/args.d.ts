/** Get a flag's value from --flag value or --flag=value without modifying args. */
export declare function getFlag(args: string[], name: string): string | undefined;
/**
 * Check if a boolean flag is present and remove it from args. Value forms
 * (`--flag=true`) are rejected rather than silently ignored.
 */
export declare function takeBoolFlag(args: string[], flag: string): boolean;
/**
 * Remove a flag value from args, supporting --flag value and --flag=value.
 * Throws VALIDATION_ERROR when the flag is present with a missing or blank
 * value, when it is repeated, or when the next token is another flag (use
 * --flag=value for a dash-leading value). Scanning stops at `--`.
 */
export declare function takeRequiredFlag(args: string[], flag: string): string | undefined;
/** Collect all values for a repeatable flag without modifying args. */
export declare function getAllFlags(args: string[], flag: string): string[];
/** Like getAllFlags, but removes every occurrence from args. */
export declare function takeAllFlags(args: string[], flag: string): string[];
/** Remove and return the first positional argument, honoring a `--` separator. */
export declare function takePositional(args: string[]): string | undefined;
/** Parse and validate a required numeric argument. */
export declare function requireNumber(raw: string | undefined, label: string): number;
export declare function parseJsonValue(raw: string, flag: string): unknown;
/**
 * Reject flags in `args` that are not listed in `known`. Positionals and
 * `--help`/`-h` always pass; `--` ends flag scanning. Value forms
 * (`--flag=v`) are matched by flag name only. Throws VALIDATION_ERROR listing
 * every offending flag plus the command's valid flags for one-turn correction.
 */
export declare function rejectUnknownFlags(args: string[], known: readonly string[], command: string, sub: string): void;
