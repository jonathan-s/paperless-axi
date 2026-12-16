# paperless-axi

Agent-ergonomic CLI for [Paperless-ngx](https://docs.paperless-ngx.com/), built on the [AXI](https://axi.md/) principles: TOON output, minimal default schemas, content truncation, definitive empty states, structured errors, idempotent mutations, content-first home view, and contextual next-step hints.

The Paperless endpoint map and request conventions are adapted from [`paperless-ngx-mcp`](https://github.com/cubinet-code/paperless-ngx-mcp) (cubinet-code, ISC); the CLI conventions are adapted from [`gh-axi`](https://github.com/kunchenguid/gh-axi) (MIT). See [NOTICE](NOTICE).

## Contents

- [Why wrap paperless-ngx-mcp](#why-wrap-paperless-ngx-mcp)
- [Install and configure](#install-and-configure)
- [Usage](#usage)
- [Commands](#commands)
- [Agent integration](#agent-integration)
- [Development](#development)
- [Not covered in v0.1](#not-covered-in-v01)

## Why wrap paperless-ngx-mcp

Among the three Paperless MCP servers surveyed, `paperless-ngx-mcp` (cubinet-code) was chosen as the substrate because it has the broadest Paperless 3.6 API coverage (documents, versions, OCR templates, workflows, mail, share links, trash, tasks), is version-matched to the Paperless server and exercises its CI against a live Paperless container, and its `PaperlessAPI` client is the reusable core. Its MCP handlers are coupled to the MCP server, so this CLI adapts its client shape (auth header, hard request deadlines, credential scrubbing, endpoint map) onto native `fetch` and adds AXI command ergonomics on top.

## Install and configure

`paperless-axi` is not published to npm yet. Two verified ways to run it from the GitHub repo (Node.js >= 20 and npm are required; the built CLI is committed in `dist/`, so no build step is needed):

Zero-install, one command at a time:

```sh
npx -y github:jonathan-s/paperless-axi --version
```

Global install (needed for `setup hooks` and a short `paperless-axi` command):

```sh
npm install -g https://github.com/jonathan-s/paperless-axi/archive/refs/heads/main.tar.gz
```

From a clone, for development:

```sh
git clone https://github.com/jonathan-s/paperless-axi.git
cd paperless-axi && npm install && npm run build && npm link
```

The examples below use the short `paperless-axi` binary; substitute `npx -y github:jonathan-s/paperless-axi` when it is not installed globally.

| Variable               | Required | Description                                                          |
| ---------------------- | -------- | -------------------------------------------------------------------- |
| `PAPERLESS_URL`        | yes      | Base URL, e.g. `http://localhost:8000` (trailing `/api` is stripped) |
| `PAPERLESS_API_KEY`    | yes      | Paperless API token (`PAPERLESS_TOKEN` is accepted as an alias)      |
| `PAPERLESS_TIMEOUT_MS` | no       | Per-request hard deadline in ms (default `60000`)                    |

```sh
export PAPERLESS_URL=http://localhost:8000
export PAPERLESS_API_KEY=your-token-here
```

## Usage

```sh
paperless-axi                                  # dashboard: server version, counts, recent documents, recent tasks
paperless-axi doc list --limit 10              # recent documents (3-field schema + correspondent name)
paperless-axi doc list --tag invoice           # resolve tag by name, filter server-side
paperless-axi doc view 42                      # metadata + truncated content preview
paperless-axi doc content 42 --full            # full text
paperless-axi doc upload ./scan.pdf --title "Invoice 2026-01" --tag invoice
paperless-axi doc update 42 --add-tag filed --title "Renamed"
paperless-axi doc history 42 --full
paperless-axi doc download 42 -o ./invoice.pdf
paperless-axi doc delete 42                    # moves to trash; already-deleted is a no-op
paperless-axi doc add-note 42 --text "Paid"
paperless-axi tag create --name invoice --color 4a90d9
paperless-axi task list --active
paperless-axi trash restore 42
paperless-axi status
paperless-axi api "documents/?query=invoice&page_size=5"
```

## Commands

| Command         | Purpose                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| `doc`           | list, view, content, upload, update, delete, download, notes, add-note, delete-note, metadata, history, suggestions |
| `tag`           | CRUD for tags (list, view, create, update, delete)                                                                  |
| `correspondent` | CRUD for correspondents                                                                                             |
| `type`          | CRUD for document types                                                                                             |
| `field`         | CRUD for custom fields                                                                                              |
| `storage-path`  | CRUD for storage paths                                                                                              |
| `saved-view`    | CRUD for saved views                                                                                                |
| `workflow`      | CRUD for workflows (`--json` for triggers and actions)                                                              |
| `mail-account`  | CRUD for mail accounts (`--json` for full payload)                                                                  |
| `mail-rule`     | CRUD for mail rules (`--json` for full payload)                                                                     |
| `share-link`    | CRUD for share links                                                                                                |
| `ocr`           | CRUD for OCR templates (`--json` for full payload)                                                                  |
| `task`          | list consumption/system tasks (`--status`, `--active`)                                                              |
| `trash`         | list, restore, empty (`--confirm`)                                                                                  |
| `status`        | server version and collection counts                                                                                |
| `api`           | raw `/api/...` escape hatch with `--method` and `--data`                                                            |
| `setup`         | `setup hooks` installs SessionStart hooks for Claude Code, Codex, OpenCode                                          |

Every command and subcommand supports `--help` with a focused flag reference (`-h` works as a synonym). Flag validation rejects unknown flags with the valid flag list inline and exit code `2`, before any Paperless configuration is read. Resource `view` accepts `--full` for the raw payload and resource `list` accepts `--fields` for extra columns. Errors are structured TOON on stdout with exit codes `0` success (including no-ops), `1` error, `2` usage error. `paperless-axi update [--check]` is a built-in self-update command.

## Agent integration

Two complementary paths to let agents discover the CLI; install whichever fits (or both):

1. **Ambient context hooks (recommended first)** — `paperless-axi setup hooks` registers a `SessionStart` hook for Claude Code, Codex and OpenCode so every session starts with the current dashboard already in context, and reports which targets were actually installed.
2. **Installable skill (lower overhead, broader harness support)** — a static discovery stub that defers to the live CLI output:

```sh
npx skills add jonathan-s/paperless-axi --skill paperless-axi
```

## Development

```sh
npm install
npm run build
npm test
npm run build:skill          # regenerate skills/paperless-axi/SKILL.md
npm run build:skill -- --check
```

## Not covered in v0.1

The following Paperless endpoints have no dedicated command yet; use `paperless-axi api`, `--json` payload flags on resource `create`/`update`, or `--full` on resource `view`: document versions, bulk edit/bulk delete, merge/split/rotate/PDF editing, AI chat, document e-mail sending, workflow triggers/actions as separate resources, mail account test/process, share-link bundles, OCR template zone testing. The `paperless-axi api` escape hatch reaches all of them.
