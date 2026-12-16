import { type PaperlessConfig } from "./config.js";
export type QueryValue = string | number | boolean | undefined | null | Array<string | number>;
export interface RequestOptions {
    method?: string;
    body?: unknown;
    query?: Record<string, QueryValue>;
}
export interface Page<T> {
    items: T[];
    total: number;
}
export interface UploadMetadata {
    title?: string;
    created?: string;
    correspondent?: number;
    document_type?: number;
    storage_path?: number;
    tags?: number[];
    archive_serial_number?: number;
}
/**
 * Thin Paperless-ngx REST client.
 *
 * Endpoint map and request conventions follow paperless-ngx-mcp
 * (cubinet-code/paperless-ngx-mcp, ISC); see NOTICE.
 */
export declare class PaperlessClient {
    private readonly config;
    constructor(config: PaperlessConfig);
    get url(): string;
    buildUrl(path: string, query?: Record<string, QueryValue>): string;
    private fetch;
    private errorFromResponse;
    private baseHeaders;
    request<T = unknown>(path: string, options?: RequestOptions): Promise<T>;
    /** Fetch a paginated (or plain array) list endpoint. */
    getPage<T>(path: string, query?: Record<string, QueryValue>): Promise<Page<T>>;
    /** GET a binary resource such as a download or thumbnail. */
    requestBinary(path: string, options?: RequestOptions): Promise<{
        bytes: Uint8Array;
        filename?: string;
    }>;
    /** POST a multipart document to the consumption endpoint; returns the task id. */
    uploadDocument(filePath: string, metadata?: UploadMetadata): Promise<string>;
}
/** Build a client from the current environment on every call (cheap; never cached). */
export declare function getClient(env?: NodeJS.ProcessEnv): PaperlessClient;
