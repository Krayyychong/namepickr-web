import type {
  ColumnMapping,
  Contestant,
  DisplaySuffixSpec,
  Entry,
  Row,
  RowValue,
} from "./types.js";

export function normalizeField(value: RowValue): string {
  if (value === null || value === undefined) return "";
  return String(value).trim().replace(/\s+/g, " ").toLowerCase();
}

export function buildContestantKey(row: Row, identityColumns: string[]): string {
  return identityColumns.map((col) => normalizeField(row[col])).join("|");
}

function buildDisplaySuffix(row: Row, spec: DisplaySuffixSpec): string {
  if (spec.kind === "none") return "";
  const raw = row[spec.column];
  if (raw === null || raw === undefined) return "";
  const str = String(raw).trim();
  switch (spec.kind) {
    case "last4": {
      const digits = str.replace(/\D/g, "");
      return digits.length >= 4 ? "****" + digits.slice(-4) : "****" + digits;
    }
    case "full":
    case "column":
      return str;
  }
}

export function dedupeIntoContestants(
  entries: Pick<Entry, "id" | "row">[],
  mapping: ColumnMapping,
): Contestant[] {
  const byKey = new Map<string, Contestant>();
  for (const entry of entries) {
    const key = buildContestantKey(entry.row, mapping.identityColumns);
    let contestant = byKey.get(key);
    if (!contestant) {
      contestant = {
        key,
        displayName: String(entry.row[mapping.nameColumn] ?? "").trim(),
        displaySuffix: buildDisplaySuffix(entry.row, mapping.displaySuffix),
        entryIds: [],
        prizeWonId: null,
      };
      byKey.set(key, contestant);
    }
    contestant.entryIds.push(entry.id);
  }
  return [...byKey.values()];
}
