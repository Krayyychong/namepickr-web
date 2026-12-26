export type RowValue = string | number | boolean | null | undefined;
export type Row = Record<string, RowValue>;

export interface Entry {
  id: number;
  row: Row;
  contestantKey: string;
}

export interface Contestant {
  key: string;
  displayName: string;
  displaySuffix: string;
  entryIds: number[];
  prizeWonId: string | null;
}

export interface DrawnBatch {
  batchIndex: number;
  winnerKeys: string[];
  timestamp: number;
}

export interface Prize {
  id: string;
  name: string;
  description: string;
  quantity: number;
  defaultBatchSize: number;
  drawn: DrawnBatch[];
}

export type DisplaySuffixSpec =
  | { kind: "none" }
  | { kind: "last4"; column: string }
  | { kind: "full"; column: string }
  | { kind: "column"; column: string };

export interface ColumnMapping {
  nameColumn: string;
  identityColumns: string[];
  displaySuffix: DisplaySuffixSpec;
}

export interface PresetRule {
  matchPrize: string;
  names: string[];
}

export type EventStatus = "setup" | "live" | "done";

export interface PickerState {
  version: 2;
  title: string;
  columnMapping: ColumnMapping | null;
  entries: Entry[];
  contestants: Contestant[];
  prizes: Prize[];
  presets: PresetRule[];
  currentPrizeIndex: number;
  currentBatchIndex: number;
  status: EventStatus;
}

export interface DrawResult {
  winners: Entry[];
  poolExhausted: boolean;
}
