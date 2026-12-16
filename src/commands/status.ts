import { encode } from "@toon-format/toon";
import { rejectUnknownFlags } from "../args.js";
import { AxiError } from "../errors.js";
import { getClient } from "../paperless.js";
import { renderHelp, renderOutput } from "../toon.js";

export const STATUS_HELP = `usage: paperless-axi status
Show Paperless server health and collection counts.
flags: (none)
examples:
  paperless-axi status`;

interface StatusResponse {
  pngx_version?: string;
  server_os?: string;
  install_type?: string;
}

interface StatisticsResponse {
  documents_total?: number;
  documents_inbox?: number | null;
  tag_count?: number;
  correspondent_count?: number;
  document_type_count?: number;
  storage_path_count?: number;
  current_asn?: number;
}

export async function statusCommand(args: string[]): Promise<string> {
  if (args.includes("--help") || args.includes("-h")) return STATUS_HELP;
  rejectUnknownFlags(args, [], "status", "(no subcommand)");
  if (args.length > 0) {
    throw new AxiError(`unexpected argument: ${args[0]}`, "VALIDATION_ERROR", [
      "paperless-axi status",
    ]);
  }

  const client = getClient();
  const [status, stats] = await Promise.all([
    client.request<StatusResponse>("/status/"),
    client.request<StatisticsResponse>("/statistics/"),
  ]);

  return renderOutput([
    encode({
      server: {
        url: client.url,
        version: status?.pngx_version ?? "unknown",
        os: status?.server_os ?? "unknown",
        install_type: status?.install_type ?? "unknown",
      },
      counts: {
        documents: stats?.documents_total ?? null,
        inbox: stats?.documents_inbox ?? null,
        tags: stats?.tag_count ?? null,
        correspondents: stats?.correspondent_count ?? null,
        document_types: stats?.document_type_count ?? null,
        storage_paths: stats?.storage_path_count ?? null,
        current_asn: stats?.current_asn ?? null,
      },
    }),
    renderHelp([
      "Run `paperless-axi doc list` for recent documents",
      "Run `paperless-axi task list --active` for unfinished tasks",
    ]),
  ]);
}
