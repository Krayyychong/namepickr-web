import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import { detectColumnMapping, parseSheet, readWorkbook } from "./parse.js";

function makeWorkbook(sheets: Record<string, unknown[][]>): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

describe("readWorkbook", () => {
  it("returns every sheet name", () => {
    const bytes = makeWorkbook({
      Summary: [["note"]],
      Entries: [["Name"], ["Alice"]],
    });
    const { summary } = readWorkbook(bytes);
    expect(summary.sheetNames).toEqual(["Summary", "Entries"]);
  });

  it("defaultSheet is the first non-empty sheet", () => {
    const bytes = makeWorkbook({
      Empty: [],
      Entries: [["Name"], ["Alice"]],
    });
    const { summary } = readWorkbook(bytes);
    expect(summary.defaultSheet).toBe("Entries");
  });

  it("defaultSheet falls back to the first sheet when all are empty", () => {
    const bytes = makeWorkbook({
      Sheet1: [],
      Sheet2: [],
    });
    const { summary } = readWorkbook(bytes);
    expect(summary.defaultSheet).toBe("Sheet1");
  });
});

describe("parseSheet", () => {
  it("returns headers + typed rows (all strings, trimmed)", () => {
    const bytes = makeWorkbook({
      Entries: [
        ["Name", "IC", "Phone"],
        ["John Tan", "900101-14-1234", "0123456789"],
        ["Alice", "910202-10-5678", "0129876543"],
      ],
    });
    const { workbook } = readWorkbook(bytes);
    const s = parseSheet(workbook, "Entries");
    expect(s.headers).toEqual(["Name", "IC", "Phone"]);
    expect(s.rows).toEqual([
      { Name: "John Tan", IC: "900101-14-1234", Phone: "0123456789" },
      { Name: "Alice", IC: "910202-10-5678", Phone: "0129876543" },
    ]);
  });

  it("skips preamble rows and detects the real header", () => {
    const bytes = makeWorkbook({
      Entries: [
        ["Participant List - Q4 2026"],
        [""],
        ["Name", "IC"],
        ["Alice", "123"],
      ],
    });
    const { workbook } = readWorkbook(bytes);
    const s = parseSheet(workbook, "Entries");
    expect(s.headers).toEqual(["Name", "IC"]);
    expect(s.rows[0]).toEqual({ Name: "Alice", IC: "123" });
  });

  it("returns empty for a missing sheet", () => {
    const bytes = makeWorkbook({ Entries: [["Name"], ["Alice"]] });
    const { workbook } = readWorkbook(bytes);
    const s = parseSheet(workbook, "DoesNotExist");
    expect(s).toEqual({ headers: [], rows: [] });
  });
});

describe("detectColumnMapping", () => {
  it("picks Name + IC + Phone when all are present", () => {
    const m = detectColumnMapping(["Name", "IC", "Phone", "Dept"]);
    expect(m.nameColumn).toBe("Name");
    expect(m.identityColumns).toEqual(["Name", "IC", "Phone"]);
    expect(m.displaySuffix).toEqual({ kind: "last4", column: "IC" });
  });

  it("falls back to column 0 as name when no name pattern matches", () => {
    const m = detectColumnMapping(["Dept", "Email"]);
    expect(m.nameColumn).toBe("Dept");
    expect(m.identityColumns).toEqual(["Dept"]);
    expect(m.displaySuffix).toEqual({ kind: "none" });
  });

  it("uses none suffix when IC is absent", () => {
    const m = detectColumnMapping(["Name", "Phone"]);
    expect(m.displaySuffix).toEqual({ kind: "none" });
    expect(m.identityColumns).toEqual(["Name", "Phone"]);
  });
});
