import { encode } from "@toon-format/toon";
import { AxiError, installSessionStartHooks, sessionStartHookStatus, } from "axi-sdk-js";
import { renderHelp, renderOutput } from "../toon.js";
export const SETUP_HELP = `usage: paperless-axi setup hooks
Install or repair agent SessionStart hooks for paperless-axi ambient context, then report what is installed.

flags: (none)
examples:
  paperless-axi setup hooks
`;
export async function setupCommand(args) {
    if (args.includes("--help") || args.includes("-h"))
        return SETUP_HELP;
    if (args.length !== 1 || args[0] !== "hooks") {
        throw new AxiError("Unknown setup action", "VALIDATION_ERROR", [
            "Run `paperless-axi setup hooks`",
            "Run `paperless-axi setup --help` for usage",
        ]);
    }
    const errors = [];
    installSessionStartHooks({ onError: (message) => errors.push(message) });
    let targets;
    try {
        const status = sessionStartHookStatus();
        targets = {
            claude_code: status.claude.installed,
            codex: status.codex.installed,
            opencode: status.opencode.installed,
        };
    }
    catch {
        targets = undefined;
    }
    const installedCount = targets
        ? Object.values(targets).filter(Boolean).length
        : 0;
    if (installedCount === 0) {
        throw new AxiError("No SessionStart hooks were installed", "UNKNOWN", [
            ...(errors.length > 0 ? errors : []),
            "Install globally from GitHub (`npm install -g https://github.com/jonathan-s/paperless-axi/archive/refs/heads/main.tar.gz`), then retry `paperless-axi setup hooks`",
        ]);
    }
    return renderOutput([
        encode({
            hooks: {
                status: "installed",
                targets,
                ...(errors.length > 0 ? { errors: errors.join("; ") } : {}),
            },
        }),
        renderHelp([
            "Restart your agent session to receive paperless-axi ambient context",
        ]),
    ]);
}
//# sourceMappingURL=setup.js.map