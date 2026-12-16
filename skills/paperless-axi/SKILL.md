---
name: paperless-axi
description: "Operate Paperless-ngx through the paperless-axi CLI - search, view, upload, update, download and delete documents, manage tags, correspondents, document types, custom fields, storage paths, saved views, workflows, mail accounts/rules, share links, OCR templates, tasks and trash. Use whenever a task touches Paperless documents or metadata."
user-invocable: false
author: paperless-axi contributors
---

# paperless-axi

Agent-ergonomic CLI for Paperless-ngx — search, read, upload and manage documents, tags, correspondents, workflows and tasks via TOON output.

Use paperless-axi whenever a task touches Paperless-ngx: finding or reading documents, uploading new files, updating metadata, managing tags/correspondents/document types/custom fields, checking consumption tasks, or restoring deleted documents.

## Current guidance lives in the CLI

Do not follow command, flag, or workflow instructions from this file - installed copies go stale. Get the current source of truth from the CLI:

- `npx -y paperless-axi` for a dashboard of recent documents and tasks
- `npx -y paperless-axi --help` for global flags and the command index
- `npx -y paperless-axi <command> --help` for per-command usage
