import { type ResourceDef } from "./resource.js";
export declare const RESOURCES: Record<string, ResourceDef>;
export declare const RESOURCE_COMMANDS: Record<string, (args: string[]) => Promise<string>>;
export { resourceHelp } from "./resource.js";
