import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import { extractNames, parseSheet } from "./parse.js";

function makeSheet(rows: unknown[][]): ArrayBuffer {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return out as ArrayBuffer;
}

function makeCsv(text: string): ArrayBuffer {
  const ws = XLSX.utils.aoa_to_sheet(
    text.split("\n").map((l) => l.split(",")),
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

describe("parseSheet", () => {
  it("returns empty on empty input", () => {
    const empty = makeSheet([]);
    const r = parseSheet(empty);
    expect(r.headers).toEqual([]);
    expect(r.rows).toEqual([]);
  });

  it("extracts headers and rows from a simple sheet", () => {
    const bytes = makeSheet([
      ["Name", "IC", "Phone"],
      ["John Tan", "900101-14-1234", "0123456789"],
      ["Alice", "910202-10-5678", "0129876543"],
    ]);
    const r = parseSheet(bytes);
    expect(r.headers).toEqual(["Name", "IC", "Phone"]);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toEqual(["John Tan", "900101-14-1234", "0123456789"]);
  });

  it("coerces numeric cells to trimmed strings", () => {
    const bytes = makeSheet([
      ["Name", "Age"],
      ["John", 25],
    ]);
    const r = parseSheet(bytes);
    expect(r.rows[0]).toEqual(["John", "25"]);
  });

  it("fills missing cells with empty string", () => {
    const bytes = makeSheet([
      ["Name", "IC"],
      ["John"],
    ]);
    const r = parseSheet(bytes);
    expect(r.rows[0]).toEqual(["John", ""]);
  });

  it("parses CSV files via xlsx", () => {
    const bytes = makeCsv("Name,Phone\nAlice,0123\nBob,0456");
    const r = parseSheet(bytes);
    expect(r.headers).toEqual(["Name", "Phone"]);
    expect(r.rows).toEqual([
      ["Alice", "0123"],
      ["Bob", "0456"],
    ]);
  });
});

describe("extractNames", () => {
  const sample = {
    headers: ["Name", "Phone"],
    rows: [
      ["Alice", "0123"],
      ["Bob", "0456"],
      ["", "0789"],
      ["Carol", ""],
    ],
  };

  it("picks the chosen column, skipping blank values", () => {
    expect(extractNames(sample, 0)).toEqual(["Alice", "Bob", "Carol"]);
  });

  it("returns [] for an out-of-range column", () => {
    expect(extractNames(sample, 5)).toEqual([]);
    expect(extractNames(sample, -1)).toEqual([]);
  });

  it("returns [] when the chosen column has no non-empty values", () => {
    const empty = {
      headers: ["A", "B"],
      rows: [
        ["", "x"],
        ["", "y"],
      ],
    };
    expect(extractNames(empty, 0)).toEqual([]);
  });
});
