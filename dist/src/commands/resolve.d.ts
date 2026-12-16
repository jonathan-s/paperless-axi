import type { PaperlessClient } from "../paperless.js";
/**
 * Resolve a resource reference (numeric id or object name) to a Paperless id.
 * `path` is the API collection path, e.g. "tags".
 */
export declare function resolveResourceId(client: PaperlessClient, path: string, value: string, label: string, command: string): Promise<number>;
/** Best-effort id → name map for display; never throws. */
export declare function lookupNames(client: PaperlessClient, path: string, ids: number[]): Promise<Map<number, string>>;
/** Best-effort single-resource name lookup; never throws. */
export declare function lookupName(client: PaperlessClient, path: string, id: number | null | undefined): Promise<string | undefined>;
export declare function displayRef(id: number | null | undefined, name: string | undefined): string;
