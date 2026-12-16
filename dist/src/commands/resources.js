import { boolYesNo, custom, field, joinArray, truncate, } from "../toon.js";
import { createResourceCommand } from "./resource.js";
const jsonString = (key, limit) => custom(key, (item) => {
    const value = item[key];
    if (value === null || value === undefined)
        return null;
    const text = typeof value === "string" ? value : JSON.stringify(value);
    return limit !== undefined && text.length > limit ? text.slice(0, limit) : text;
});
const tag = {
    command: "tag",
    path: "tags",
    singular: "tag",
    plural: "tags",
    listSchema: [field("id"), field("name"), field("document_count")],
    detailSchema: [
        field("id"),
        field("name"),
        field("document_count"),
        field("is_inbox_tag"),
        field("matching_algorithm"),
        joinArray("match", "", "match"),
    ],
    flags: [
        { flag: "--name", field: "name", kind: "string", help: "--name <text> (required on create)", required: true },
        { flag: "--color", field: "color", kind: "string", help: "--color <hex> (without #)" },
        { flag: "--is-inbox-tag", field: "is_inbox_tag", kind: "boolean", help: "--is-inbox-tag" },
        { flag: "--matching-algorithm", field: "matching_algorithm", kind: "number", help: "--matching-algorithm <n>" },
        { flag: "--match", field: "match", kind: "stringList", help: "--match <text> (repeatable)" },
    ],
    examples: [
        "paperless-axi tag list",
        'paperless-axi tag create --name "invoice" --color 4a90d9',
        'paperless-axi tag update 4 --name "invoices"',
        "paperless-axi tag delete 4",
    ],
};
const correspondent = {
    command: "correspondent",
    path: "correspondents",
    singular: "correspondent",
    plural: "correspondents",
    listSchema: [field("id"), field("name"), field("document_count")],
    detailSchema: [
        field("id"),
        field("name"),
        field("document_count"),
        field("matching_algorithm"),
        joinArray("match", "", "match"),
    ],
    flags: [
        { flag: "--name", field: "name", kind: "string", help: "--name <text> (required on create)", required: true },
        { flag: "--matching-algorithm", field: "matching_algorithm", kind: "number", help: "--matching-algorithm <n>" },
        { flag: "--match", field: "match", kind: "stringList", help: "--match <text> (repeatable)" },
    ],
    examples: [
        "paperless-axi correspondent list",
        'paperless-axi correspondent create --name "ACME Corp"',
        'paperless-axi correspondent update 3 --name "ACME Corporation"',
    ],
};
const documentType = {
    command: "type",
    path: "document_types",
    singular: "document_type",
    plural: "document types",
    listSchema: [field("id"), field("name"), field("document_count")],
    detailSchema: [
        field("id"),
        field("name"),
        field("document_count"),
        field("matching_algorithm"),
        joinArray("match", "", "match"),
    ],
    flags: [
        { flag: "--name", field: "name", kind: "string", help: "--name <text> (required on create)", required: true },
        { flag: "--matching-algorithm", field: "matching_algorithm", kind: "number", help: "--matching-algorithm <n>" },
        { flag: "--match", field: "match", kind: "stringList", help: "--match <text> (repeatable)" },
    ],
    examples: [
        "paperless-axi type list",
        'paperless-axi type create --name "Invoice"',
        'paperless-axi type update 2 --name "Receipt"',
    ],
};
const customField = {
    command: "field",
    path: "custom_fields",
    singular: "custom_field",
    plural: "custom fields",
    listSchema: [field("id"), field("name"), field("data_type")],
    detailSchema: [
        field("id"),
        field("name"),
        field("data_type"),
        jsonString("extra_data", 160),
    ],
    flags: [
        { flag: "--name", field: "name", kind: "string", help: "--name <text> (required on create)", required: true },
        { flag: "--data-type", field: "data_type", kind: "string", help: "--data-type <type> (required on create, e.g. string, date, monetary, select)", required: true },
        { flag: "--extra-data", field: "extra_data", kind: "json", help: "--extra-data <json>" },
    ],
    examples: [
        "paperless-axi field list",
        'paperless-axi field create --name "Due date" --data-type date',
        'paperless-axi field update 5 --name "Payment due"',
    ],
};
const storagePath = {
    command: "storage-path",
    path: "storage_paths",
    singular: "storage_path",
    plural: "storage paths",
    listSchema: [field("id"), field("name"), truncate("path", 60), field("document_count")],
    detailSchema: [
        field("id"),
        field("name"),
        field("path"),
        field("document_count"),
        field("matching_algorithm"),
        joinArray("match", "", "match"),
    ],
    flags: [
        { flag: "--name", field: "name", kind: "string", help: "--name <text> (required on create)", required: true },
        { flag: "--path", field: "path", kind: "string", help: "--path <template> (required on create)", required: true },
        { flag: "--matching-algorithm", field: "matching_algorithm", kind: "number", help: "--matching-algorithm <n>" },
        { flag: "--match", field: "match", kind: "stringList", help: "--match <text> (repeatable)" },
    ],
    examples: [
        "paperless-axi storage-path list",
        'paperless-axi storage-path create --name "Invoices" --path "{created_year}/{correspondent}/{title}"',
    ],
};
const savedView = {
    command: "saved-view",
    path: "saved_views",
    singular: "saved_view",
    plural: "saved views",
    listSchema: [field("id"), field("name")],
    detailSchema: [
        field("id"),
        field("name"),
        boolYesNo("show_on_dashboard"),
        boolYesNo("show_in_sidebar"),
        field("sort_field"),
        field("sort_reverse"),
        jsonString("filter_rules", 200),
    ],
    flags: [
        { flag: "--name", field: "name", kind: "string", help: "--name <text> (required on create)", required: true },
        { flag: "--show-on-dashboard", field: "show_on_dashboard", kind: "boolean", help: "--show-on-dashboard" },
        { flag: "--show-in-sidebar", field: "show_in_sidebar", kind: "boolean", help: "--show-in-sidebar" },
        { flag: "--sort-field", field: "sort_field", kind: "string", help: "--sort-field <field>" },
        { flag: "--sort-reverse", field: "sort_reverse", kind: "boolean", help: "--sort-reverse" },
        { flag: "--filter-rules", field: "filter_rules", kind: "json", help: "--filter-rules <json array>" },
    ],
    examples: [
        "paperless-axi saved-view list",
        'paperless-axi saved-view create --name "Recent invoices" --filter-rules \'[{"rule_type":2,"value":"invoice"}]\'',
    ],
};
const workflow = {
    command: "workflow",
    path: "workflows",
    singular: "workflow",
    plural: "workflows",
    listSchema: [field("id"), field("name"), boolYesNo("enabled")],
    detailSchema: [
        field("id"),
        field("name"),
        boolYesNo("enabled"),
        custom("triggers", (item) => (Array.isArray(item.triggers) ? item.triggers.length : null)),
        custom("actions", (item) => (Array.isArray(item.actions) ? item.actions.length : null)),
    ],
    flags: [
        { flag: "--name", field: "name", kind: "string", help: "--name <text> (required on create)", required: true },
        { flag: "--enabled", field: "enabled", kind: "boolean", help: "--enabled" },
    ],
    examples: [
        "paperless-axi workflow list",
        "paperless-axi workflow view 1",
        "paperless-axi workflow delete 1",
    ],
};
const mailAccount = {
    command: "mail-account",
    path: "mail_accounts",
    singular: "mail_account",
    plural: "mail accounts",
    listSchema: [field("id"), field("name")],
    detailSchema: [field("id"), field("name")],
    flags: [
        { flag: "--name", field: "name", kind: "string", help: "--name <text> (required on create)", required: true },
    ],
    examples: [
        "paperless-axi mail-account list",
        "paperless-axi mail-account view 1",
    ],
};
const mailRule = {
    command: "mail-rule",
    path: "mail_rules",
    singular: "mail_rule",
    plural: "mail rules",
    listSchema: [field("id"), field("name")],
    detailSchema: [field("id"), field("name")],
    flags: [
        { flag: "--name", field: "name", kind: "string", help: "--name <text> (required on create)", required: true },
    ],
    examples: [
        "paperless-axi mail-rule list",
        "paperless-axi mail-rule view 1",
    ],
};
const shareLink = {
    command: "share-link",
    path: "share_links",
    singular: "share_link",
    plural: "share links",
    nameField: null,
    listSchema: [field("id"), field("document"), field("created"), field("expiration")],
    flags: [
        { flag: "--document", field: "document", kind: "number", help: "--document <id> (required on create)", required: true },
        { flag: "--expiration", field: "expiration", kind: "string", help: "--expiration <ISO date>" },
    ],
    examples: [
        "paperless-axi share-link list",
        "paperless-axi share-link create --document 12 --expiration 2027-01-01T00:00:00Z",
        "paperless-axi share-link delete 3",
    ],
};
const ocrTemplate = {
    command: "ocr",
    path: "ocr_templates",
    singular: "ocr_template",
    plural: "OCR templates",
    listSchema: [field("id"), field("name")],
    detailSchema: [field("id"), field("name")],
    flags: [
        { flag: "--name", field: "name", kind: "string", help: "--name <text> (required on create)", required: true },
    ],
    examples: [
        "paperless-axi ocr list",
        "paperless-axi ocr view 1",
        "paperless-axi ocr delete 1",
    ],
};
export const RESOURCES = {
    tag,
    correspondent,
    type: documentType,
    field: customField,
    "storage-path": storagePath,
    "saved-view": savedView,
    workflow,
    "mail-account": mailAccount,
    "mail-rule": mailRule,
    "share-link": shareLink,
    ocr: ocrTemplate,
};
export const RESOURCE_COMMANDS = Object.fromEntries(Object.entries(RESOURCES).map(([name, def]) => [name, createResourceCommand(def)]));
export { resourceHelp } from "./resource.js";
//# sourceMappingURL=resources.js.map