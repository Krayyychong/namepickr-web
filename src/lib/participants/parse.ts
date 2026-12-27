import * as XLSX from "xlsx";

import type { ColumnMapping, Row } from "../picker/types.js";

export interface ParsedSheet {
  headers: string[];
  rows: Row[];
}

export interface WorkbookSummary {
  sheetNames: string[];
  defaultSheet: string;
}

const HEADER_HINTS = [
  /^name$/i,
  /^full\s*name$/i,
  /^participant$/i,
  /^ic$/i,
  /^nric$/i,
  /^ic\s*(no|number|num)$/i,
  /^identity/i,
  /^phone$/i,
  /^contact$/i,
  /^mobile$/i,
  /^tel/i,
  /^hp$/i,
  /^email$/i,
];

const NAME_PATTERNS = [/^name$/i, /^full\s*name$/i, /^participant$/i];
const IC_PATTERNS = [/^ic$/i, /^nric$/i, /^ic\s*(no|number|num)$/i, /^identity/i];
const PHONE_PATTERNS = [
  /^phone$/i,
  /^contact$/i,
  /^mobile$/i,
  /^tel/i,
  /^hp$/i,
];

function matchAny(value: string, patterns: RegExp[]): boolean {
  return patterns.some((p) => p.test(value));
}

function rowLooksLikeHeader(row: unknown[]): boolean {
  const nonEmpty = row.filter((c) => String(c ?? "").trim() !== "");
  if (nonEmpty.length < 2) return false;
  return nonEmpty.some((c) => {
    const str = String(c).trim();
    return HEADER_HINTS.some((p) => p.test(str));
  });
}

function readAoa(sheet: XLSX.WorkSheet): unknown[][] {
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
    raw: false,
    defval: "",
  });
}

export function readWorkbook(bytes: ArrayBuffer): {
  workbook: XLSX.WorkBook;
  summary: WorkbookSummary;
} {
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheetNames = workbook.SheetNames;
  let defaultSheet = sheetNames[0] ?? "";
  for (const name of sheetNames) {
    const aoa = readAoa(workbook.Sheets[name]);
    if (aoa.some((row) => row.some((c) => String(c ?? "").trim() !== ""))) {
      defaultSheet = name;
      break;
    }
  }
  return { workbook, summary: { sheetNames, defaultSheet } };
}

export function parseSheet(
  workbook: XLSX.WorkBook,
  sheetName: string,
): ParsedSheet {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return { headers: [], rows: [] };
  const aoa = readAoa(sheet);
  if (aoa.length === 0) return { headers: [], rows: [] };

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(20, aoa.length); i++) {
    if (rowLooksLikeHeader(aoa[i])) {
      headerRowIdx = i;
      break;
    }
  }

  const headers = (aoa[headerRowIdx] ?? []).map((h) =>
    String(h ?? "").trim(),
  );
  const rows: Row[] = aoa.slice(headerRowIdx + 1).map((row) => {
    const obj: Row = {};
    headers.forEach((h, i) => {
      obj[h] = String(row[i] ?? "").trim();
    });
    return obj;
  });
  return { headers, rows };
}

export function detectColumnMapping(headers: string[]): ColumnMapping {
  const nameColumn =
    headers.find((h) => matchAny(h, NAME_PATTERNS)) ?? headers[0] ?? "";
  const icColumn = headers.find((h) => matchAny(h, IC_PATTERNS));
  const phoneColumn = headers.find((h) => matchAny(h, PHONE_PATTERNS));

  const identityColumns: string[] = [nameColumn];
  if (icColumn) identityColumns.push(icColumn);
  if (phoneColumn) identityColumns.push(phoneColumn);

  const displaySuffix = icColumn
    ? ({ kind: "last4", column: icColumn } as const)
    : ({ kind: "none" } as const);

  return { nameColumn, identityColumns, displaySuffix };
}
