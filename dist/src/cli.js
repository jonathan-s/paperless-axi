import { encode } from "@toon-format/toon";
import { exitCodeForError, runAxiCli } from "axi-sdk-js";
import { AxiError } from "./errors.js";
import { VERSION } from "./version.js";
import { apiCommand } from "./commands/api.js";
import { docCommand } from "./commands/doc.js";
import { homeCommand } from "./commands/home.js";
import { RESOURCE_COMMANDS } from "./commands/resources.js";
import { setupCommand } from "./commands/setup.js";
import { statusCommand } from "./commands/status.js";
import { taskCommand } from "./commands/task.js";
import { trashCommand } from "./commands/trash.js";
import { renderHelp, renderOutput } from "./toon.js";
export const DESCRIPTION = "Agent-ergonomic CLI for Paperless-ngx — search, read, upload and manage documents, tags, correspondents, workflows and tasks via TOON output.";
export const TOP_HELP = `usage: paperless-axi [command] [args] [flags]
commands[18]:
  (none)=dashboard, doc, tag, correspondent, type, field, storage-path, saved-view, workflow, mail-account, mail-rule, share-link, ocr, task, trash, status, api, setup
config:
  PAPERLESS_URL (required, e.g. http://localhost:8000), PAPERLESS_API_KEY or PAPERLESS_TOKEN (required), PAPERLESS_TIMEOUT_MS (default 60000)
flags[2]:
  --help (after any command), -v/-V/--version
examples:
  paperless-axi
  paperless-axi doc list --limit 10
  paperless-axi doc list --tag invoice
  paperless-axi doc view 42
  paperless-axi doc upload ./scan.pdf --title "Invoice"
  paperless-axi tag list
  paperless-axi task list --active
  paperless-axi status`;
function formatCliError(error) {
    const axiError = error instanceof AxiError
        ? error
        : new AxiError(error instanceof Error ? error.message : String(error), "UNKNOWN");
    const blocks = [encode({ error: axiError.message, code: axiError.code })];
    if (axiError.suggestions.length > 0) {
        blocks.push(renderHelp(axiError.suggestions));
    }
    return {
        output: `${renderOutput(blocks)}\n`,
        exitCode: exitCodeForError(axiError),
    };
}
/** Accept `-h` as a synonym for `--help` at the top level. */
function normalizeArgv(argv) {
    if (argv.length === 1 && argv[0] === "-h")
        return ["--help"];
    return argv;
}
export async function main(argv = process.argv.slice(2)) {
    await runAxiCli({
        description: DESCRIPTION,
        version: VERSION,
        topLevelHelp: TOP_HELP,
        argv: normalizeArgv(argv),
        home: (args) => homeCommand(args),
        commands: {
            doc: (args) => docCommand(args),
            ...RESOURCE_COMMANDS,
            task: (args) => taskCommand(args),
            trash: (args) => trashCommand(args),
            status: (args) => statusCommand(args),
            api: (args) => apiCommand(args),
            setup: (args) => setupCommand(args),
        },
        formatError: formatCliError,
    });
}
//# sourceMappingURL=cli.js.map