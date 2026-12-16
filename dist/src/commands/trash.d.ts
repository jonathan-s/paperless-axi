export declare const TRASH_FLAGS: Record<string, readonly string[]>;
export declare const TRASH_HELP = "usage: paperless-axi trash <subcommand> [args] [flags]\nsubcommands[3]:\n  list, restore <id>, empty\nflags{list}:\n  --limit <n> (default 25)\nflags{restore}: (none)\nflags{empty}:\n  --confirm (required; permanently deletes everything in the trash)\nexamples:\n  paperless-axi trash list\n  paperless-axi trash restore 42\n  paperless-axi trash empty --confirm";
export declare function trashCommand(args: string[]): Promise<string>;
