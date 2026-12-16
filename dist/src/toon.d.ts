/**
 * Field extractor definitions for transforming Paperless JSON into flat
 * TOON-friendly objects. Adapted from gh-axi (MIT, Kun Chen). See NOTICE.
 */
export type FieldDef = {
    type: "field";
    key: string;
    as?: string;
} | {
    type: "pluck";
    key: string;
    subkey: string;
    as?: string;
} | {
    type: "joinArray";
    key: string;
    subkey: string;
    as?: string;
    empty?: string;
} | {
    type: "relativeTime";
    key: string;
    as?: string;
} | {
    type: "boolYesNo";
    key: string;
    as?: string;
} | {
    type: "mapEnum";
    key: string;
    map: Record<string, string>;
    fallback?: string;
    as?: string;
} | {
    type: "lower";
    key: string;
    as?: string;
} | {
    type: "truncate";
    key: string;
    limit?: number;
    as?: string;
} | {
    type: "custom";
    as: string;
    fn: (item: Record<string, any>) => unknown;
};
export declare function field(key: string, as?: string): FieldDef;
export declare function pluck(key: string, subkey: string, as?: string): FieldDef;
export declare function joinArray(key: string, subkey: string, as?: string, empty?: string): FieldDef;
export declare function relativeTime(key: string, as?: string): FieldDef;
export declare function boolYesNo(key: string, as?: string): FieldDef;
export declare function mapEnum(key: string, map: Record<string, string>, fallback?: string, as?: string): FieldDef;
export declare function lower(key: string, as?: string): FieldDef;
export declare function truncate(key: string, limit?: number, as?: string): FieldDef;
export declare function custom(as: string, fn: (item: Record<string, any>) => unknown): FieldDef;
export declare const DEFAULT_TRUNCATE_CHARS = 120;
export declare function truncateText(text: string, limit?: number): {
    preview: string;
    totalChars: number;
    truncated: boolean;
};
export declare function extract(item: Record<string, any>, schema: FieldDef[]): Record<string, unknown>;
/** Render a labeled list of items as TOON. */
export declare function renderList(label: string, items: Record<string, any>[], schema: FieldDef[]): string;
/** Render a single labeled detail object as TOON. */
export declare function renderDetail(label: string, item: Record<string, any>, schema: FieldDef[]): string;
/** Render help suggestions (manual formatting — encode() inlines primitive arrays). */
export declare function renderHelp(lines: string[]): string;
/** Render an error in TOON format. */
export declare function renderError(message: string, code: string, suggestions?: string[]): string;
/** Combine multiple TOON blocks into a single output string. */
export declare function renderOutput(blocks: string[]): string;
/** A definitive or partial count line for list outputs. */
export declare function formatCountLine(options: {
    label: string;
    count: number;
    total?: number;
}): string;
/** Extract one subcommand's flag block from a full command help text. */
export declare function focusedSubHelp(fullHelp: string, command: string, sub: string, usageArgs?: string): string;
