import { DESCRIPTION } from "./cli.js";
export const SKILL_DESCRIPTION = "Operate Paperless-ngx through the paperless-axi CLI - search, view, upload, update, download and delete documents, " +
    "manage tags, correspondents, document types, custom fields, storage paths, saved views, workflows, mail accounts/rules, " +
    "share links, OCR templates, tasks and trash. Use whenever a task touches Paperless documents or metadata.";
export const SKILL_AUTHOR = "paperless-axi contributors";
export const MAX_SKILL_MARKDOWN_CHARS = 2500;
function yamlDoubleQuote(value) {
    return JSON.stringify(value);
}
/**
 * Render the installable SKILL.md for the paperless-axi skill.
 *
 * This is a discovery stub, not a copy of CLI guidance. Installed skills go
 * stale; `paperless-axi` (dashboard), `paperless-axi --help`, and
 * `paperless-axi <command> --help` do not.
 */
export function createSkillMarkdown() {
    const markdown = `---
name: paperless-axi
description: ${yamlDoubleQuote(SKILL_DESCRIPTION)}
user-invocable: false
author: ${SKILL_AUTHOR}
---

# paperless-axi

${DESCRIPTION}

Use paperless-axi whenever a task touches Paperless-ngx: finding or reading documents, uploading new files, updating metadata, managing tags/correspondents/document types/custom fields, checking consumption tasks, or restoring deleted documents.

## Current guidance lives in the CLI

Do not follow command, flag, or workflow instructions from this file - installed copies go stale. Get the current source of truth from the CLI:

- \`npx -y github:jonathan-s/paperless-axi\` for a dashboard of recent documents and tasks
- \`npx -y github:jonathan-s/paperless-axi --help\` for global flags and the command index
- \`npx -y github:jonathan-s/paperless-axi <command> --help\` for per-command usage

The CLI is not published to npm yet; it runs via \`npx -y github:jonathan-s/paperless-axi\`, or install globally from the GitHub tarball with \`npm install -g https://github.com/jonathan-s/paperless-axi/archive/refs/heads/main.tar.gz\`.
`;
    if (markdown.length > MAX_SKILL_MARKDOWN_CHARS) {
        throw new Error(`generated SKILL.md is ${markdown.length} chars; keep it a stub under ${MAX_SKILL_MARKDOWN_CHARS} and defer guidance to the CLI`);
    }
    return markdown;
}
//# sourceMappingURL=skill.js.map