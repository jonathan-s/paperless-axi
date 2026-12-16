import { encode } from "@toon-format/toon";
import {
  parseJsonValue,
  rejectUnknownFlags,
  takePositional,
  takeRequiredFlag,
} from "../args.js";
import { AxiError } from "../errors.js";
import { getClient, type RequestOptions } from "../paperless.js";
import { renderOutput } from "../toon.js";

const METHODS = new Set(["GET", "POST", "PATCH", "PUT", "DELETE"]);

export const API_FLAGS: Record<string, readonly string[]> = {
  "(no subcommand)": ["--method", "--data"],
};

export const API_HELP = `usage: paperless-axi api <path> [flags]
Call a Paperless REST API path relative to /api (escape hatch for endpoints without a dedicated command).
flags:
  --method <GET|POST|PATCH|PUT|DELETE> (default: POST when --data is given, otherwise GET), --data <json>
examples:
  paperless-axi api documents/42/
  paperless-axi api "documents/?query=invoice&page_size=5"
  paperless-axi api documents/42/ --method PATCH --data '{"title":"Renamed"}'
  paperless-axi api documents/post_document/ --method POST`;

export async function apiCommand(args: string[]): Promise<string> {
  if (args.includes("--help") || args.includes("-h")) return API_HELP;
  rejectUnknownFlags(args, API_FLAGS["(no subcommand)"], "api", "(no subcommand)");

  const methodRaw = takeRequiredFlag(args, "--method");
  const dataRaw = takeRequiredFlag(args, "--data");
  const path = takePositional(args);
  if (path === undefined) {
    throw new AxiError("Missing API path: paperless-axi api <path>", "VALIDATION_ERROR", [
      "paperless-axi api documents/42/",
      "Run `paperless-axi api --help` for usage",
    ]);
  }
  if (args.length > 0) {
    throw new AxiError(`unexpected argument: ${args[0]}`, "VALIDATION_ERROR", [
      "quote the path if it contains spaces or & characters",
    ]);
  }

  const method = (methodRaw ?? (dataRaw !== undefined ? "POST" : "GET")).toUpperCase();
  if (!METHODS.has(method)) {
    throw new AxiError(
      `Invalid --method "${methodRaw}": expected one of GET, POST, PATCH, PUT, DELETE`,
      "VALIDATION_ERROR",
    );
  }

  const options: RequestOptions = { method };
  if (dataRaw !== undefined) options.body = parseJsonValue(dataRaw, "--data");

  if (method === "GET" && dataRaw !== undefined) {
    throw new AxiError(
      "--data cannot be used with GET; use --method POST or PATCH",
      "VALIDATION_ERROR",
      ["paperless-axi api documents/42/ --method PATCH --data '{\"title\":\"...\"}'"],
    );
  }
  const normalizedPath = `/${path.replace(/^\/+/, "")}`;
  if (/(^|\/)\.\.(\/|$)/.test(normalizedPath)) {
    throw new AxiError(
      "API path must stay under /api; '..' segments are not allowed",
      "VALIDATION_ERROR",
      ["paperless-axi api documents/42/"],
    );
  }
  const result = await getClient().request<unknown>(normalizedPath, options);
  if (result === undefined || result === null) {
    return encode({ api: { status: "ok", method, path: normalizedPath } });
  }
  if (typeof result === "object") return encode(result);
  return renderOutput([encode({ result })]);
}
