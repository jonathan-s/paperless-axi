import { type FieldDef } from "../toon.js";
export declare const TASK_FLAGS: Record<string, readonly string[]>;
export declare const TASK_HELP = "usage: paperless-axi task <subcommand> [flags]\nsubcommands[1]:\n  list\nflags{list}:\n  --limit <n> (default 20), --status <pending|started|success|failure|revoked>, --active (only unfinished tasks)\nexamples:\n  paperless-axi task list\n  paperless-axi task list --active\n  paperless-axi task list --status failure --limit 10";
export declare const taskSchema: FieldDef[];
export declare function taskCommand(args: string[]): Promise<string>;
