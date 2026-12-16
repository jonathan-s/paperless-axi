import { type FieldDef } from "../toon.js";
export type ResourceFlagKind = "string" | "number" | "boolean" | "json" | "stringList";
export interface ResourceFlagDef {
    flag: string;
    field: string;
    kind: ResourceFlagKind;
    help: string;
    required?: boolean;
}
export interface ResourceDef {
    command: string;
    path: string;
    singular: string;
    plural: string;
    listSchema: FieldDef[];
    detailSchema?: FieldDef[];
    flags: ResourceFlagDef[];
    examples: string[];
    /** Field used for --query and default ordering; null when the resource has no name field. */
    nameField?: string | null;
}
export declare function resourceHelp(def: ResourceDef): string;
export declare function createResourceCommand(def: ResourceDef): (args: string[]) => Promise<string>;
