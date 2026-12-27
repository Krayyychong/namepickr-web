import * as XLSX from "xlsx";

export interface ParsedSheet {
  headers: string[];
  rows: string[][];
}

export function parseSheet(bytes: ArrayBuffer): ParsedSheet {
  const wb = XLSX.read(bytes, { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = wb.Sheets[sheetName];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
    raw: false,
    defval: "",
  });
  if (aoa.length === 0) return { headers: [], rows: [] };
  const [headerRow, ...rest] = aoa;
  const headers = (headerRow ?? []).map((h) => String(h ?? "").trim());
  const rows = rest.map((r) =>
    headers.map((_, i) => String(r[i] ?? "").trim()),
  );
  return { headers, rows };
}

export function extractNames(parsed: ParsedSheet, columnIndex: number): string[] {
  if (columnIndex < 0 || columnIndex >= parsed.headers.length) return [];
  return parsed.rows.map((r) => r[columnIndex] ?? "").filter((v) => v.length > 0);
}
