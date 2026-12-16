export interface PaperlessConfig {
    url: string;
    token: string;
    timeoutMs: number;
}
export declare const DEFAULT_TIMEOUT_MS = 60000;
/** Read Paperless connection settings from the environment. */
export declare function loadConfig(env?: NodeJS.ProcessEnv): PaperlessConfig;
