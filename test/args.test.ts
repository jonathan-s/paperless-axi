import { describe, expect, it } from "vitest";
import { AxiError } from "../src/errors.js";
import {
  getAllFlags,
  getFlag,
  rejectUnknownFlags,
  requireNumber,
  takeBoolFlag,
  takePositional,
  takeRequiredFlag,
} from "../src/args.js";

describe("flag helpers", () => {
  it("reads both --flag value and --flag=value forms", () => {
    expect(getFlag(["--limit", "5"], "--limit")).toBe("5");
    expect(getFlag(["--limit=5"], "--limit")).toBe("5");
    expect(getFlag(["list"], "--limit")).toBeUndefined();
  });

  it("rejects a boolean flag given a value", () => {
    expect(() => takeBoolFlag(["--active=true"], "--active")).toThrow(AxiError);
    expect(takeBoolFlag(["--active"], "--active")).toBe(true);
  });

  it("rejects a required flag with a missing value", () => {
    expect(() => takeRequiredFlag(["--title", "--full"], "--title")).toThrow(
      "--title requires a value",
    );
    expect(() => takeRequiredFlag(["--title="], "--title")).toThrow(
      "--title requires a value",
    );
  });

  it("collects repeatable flags", () => {
    expect(getAllFlags(["--tag", "a", "--tag=b"], "--tag")).toEqual(["a", "b"]);
  });

  it("validates numeric arguments", () => {
    expect(requireNumber("42", "document")).toBe(42);
    expect(() => requireNumber("abc", "document")).toThrow(AxiError);
    expect(() => requireNumber(undefined, "document")).toThrow(AxiError);
  });

  it("rejects unknown flags with valid flags in the help", () => {
    try {
      rejectUnknownFlags(["--stat", "closed"], ["--state", "--limit"], "doc", "list");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AxiError);
      const axi = error as AxiError;
      expect(axi.code).toBe("VALIDATION_ERROR");
      expect(axi.message).toContain("--stat");
      expect(axi.suggestions.join(" ")).toContain("--limit, --state");
      expect(axi.suggestions.join(" ")).toContain("--help always allowed");
    }
  });

  it("rejects a repeated single-value flag", () => {
    expect(() =>
      takeRequiredFlag(["--name", "a", "--name", "b"], "--name"),
    ).toThrow("--name may only be given once");
  });

  it("hides flags after a -- separator and treats them as positionals", () => {
    const args = ["documents/", "--", "-scan.pdf"];
    expect(takePositional(args)).toBe("documents/");
    expect(takePositional(args)).toBe("-scan.pdf");
    expect(args).toEqual([]);
    expect(takeRequiredFlag(["--", "--name"], "--name")).toBeUndefined();
  });

  it("allows --help and positionals through unknown-flag validation", () => {
    expect(() =>
      rejectUnknownFlags(["invoice", "--help", "--"], ["--limit"], "doc", "list"),
    ).not.toThrow();
  });
});
