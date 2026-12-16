import { describe, expect, it } from "vitest";
import {
  extract,
  field,
  focusedSubHelp,
  formatCountLine,
  renderHelp,
  renderList,
  truncateText,
} from "../src/toon.js";

describe("toon helpers", () => {
  it("extracts and renders minimal list schemas", () => {
    const rows = renderList(
      "tags",
      [
        { id: 1, name: "invoice", document_count: 4, secret: "hidden" },
        { id: 2, name: "tax", document_count: 0, secret: "hidden" },
      ],
      [field("id"), field("name"), field("document_count")],
    );
    expect(rows).toContain("tags[2]{id,name,document_count}:");
    expect(rows).toContain('1,invoice,4');
    expect(rows).not.toContain("hidden");
  });

  it("truncates long text with a total character count", () => {
    const result = truncateText("x".repeat(200), 120);
    expect(result.truncated).toBe(true);
    expect(result.totalChars).toBe(200);
    expect(result.preview).toHaveLength(120);
    expect(truncateText("short", 120)).toEqual({
      preview: "short",
      totalChars: 5,
      truncated: false,
    });
  });

  it("formats definitive empty and partial count lines", () => {
    expect(formatCountLine({ label: "documents", count: 0, total: 0 })).toBe(
      "documents: 0 found",
    );
    expect(formatCountLine({ label: "documents", count: 5, total: 20 })).toBe(
      "documents: 5 of 20 total",
    );
    expect(formatCountLine({ label: "documents", count: 5, total: 5 })).toBe(
      "documents: 5",
    );
  });

  it("renders help blocks", () => {
    expect(renderHelp(["a", "b"])).toBe("help[2]:\n  a\n  b");
    expect(renderHelp([])).toBe("");
  });

  it("extracts one subcommand's flag block for focused help", () => {
    const full = `usage: x
subcommands[1]:
  list
flags{list}:
  --limit <n>
flags{create}:
  --name <text>
examples:
  x list`;
    expect(focusedSubHelp(full, "x", "list", "[query]")).toContain(
      "usage: paperless-axi x list [query] [flags]",
    );
    expect(focusedSubHelp(full, "x", "list")).toContain("--limit <n>");
    expect(focusedSubHelp(full, "x", "list")).not.toContain("--name");
  });

  it("returns null for missing fields", () => {
    expect(extract({ id: 1 }, [field("title")])).toEqual({ title: null });
  });
});
