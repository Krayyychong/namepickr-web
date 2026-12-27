import { useMemo, useState } from "react";
import type * as XLSX from "xlsx";

import { dedupeIntoContestants } from "../../lib/picker/identity.js";
import type { ColumnMapping, DisplaySuffixSpec, Row } from "../../lib/picker/types.js";
import {
  detectColumnMapping,
  parseSheet,
  readWorkbook,
} from "../../lib/participants/parse.js";

export interface ParticipantUploadProps {
  eventId: string;
  tenantSlug: string | null;
  canEdit: boolean;
}

type Mode = "paste" | "upload";

type SuffixKind = DisplaySuffixSpec["kind"];
const SUFFIX_OPTIONS: { kind: SuffixKind; label: string }[] = [
  { kind: "none", label: "No suffix" },
  { kind: "last4", label: "Last 4 digits of..." },
  { kind: "full", label: "Full value of..." },
  { kind: "column", label: "Value of..." },
];

function withTenant(path: string, tenantSlug: string | null): string {
  return tenantSlug ? `${path}?tenant=${tenantSlug}` : path;
}

async function submit(
  eventId: string,
  tenantSlug: string | null,
  rows: Row[],
  columnMapping: ColumnMapping,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const res = await fetch(
    withTenant(`/api/events/${eventId}/participants`, tenantSlug),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ columnMapping, rows }),
    },
  );
  if (res.ok) return { ok: true };
  const body = (await res.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  return { ok: false, message: body?.error?.message ?? `HTTP ${res.status}` };
}

export function ParticipantUpload({
  eventId,
  tenantSlug,
  canEdit,
}: ParticipantUploadProps) {
  const [mode, setMode] = useState<Mode>("paste");
  const [pasted, setPasted] = useState("");
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [activeSheet, setActiveSheet] = useState<string>("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const preview = useMemo(() => {
    if (!mapping || rows.length === 0) return [];
    const rowsWithIds = rows.map((row, i) => ({ id: String(i), row }));
    return dedupeIntoContestants(rowsWithIds, mapping).slice(0, 5);
  }, [mapping, rows]);

  const contestantCount = useMemo(() => {
    if (!mapping || rows.length === 0) return 0;
    const rowsWithIds = rows.map((row, i) => ({ id: String(i), row }));
    return dedupeIntoContestants(rowsWithIds, mapping).length;
  }, [mapping, rows]);

  if (!canEdit) return null;

  function loadSheet(wb: XLSX.WorkBook, name: string) {
    const { headers: h, rows: r } = parseSheet(wb, name);
    setActiveSheet(name);
    setHeaders(h);
    setRows(r);
    setMapping(h.length > 0 ? detectColumnMapping(h) : null);
  }

  async function onFile(file: File) {
    setStatus(null);
    try {
      const bytes = await file.arrayBuffer();
      const { workbook: wb, summary } = readWorkbook(bytes);
      setWorkbook(wb);
      setSheetNames(summary.sheetNames);
      setFileName(file.name);
      loadSheet(wb, summary.defaultSheet);
    } catch (err) {
      setStatus(
        `Could not read file: ${err instanceof Error ? err.message : "unknown"}`,
      );
      setWorkbook(null);
      setSheetNames([]);
      setHeaders([]);
      setRows([]);
      setMapping(null);
    }
  }

  function onChangeSheet(name: string) {
    if (!workbook) return;
    loadSheet(workbook, name);
  }

  function updateMapping(patch: Partial<ColumnMapping>) {
    if (!mapping) return;
    setMapping({ ...mapping, ...patch });
  }

  function toggleIdentityColumn(col: string, checked: boolean) {
    if (!mapping) return;
    const current = new Set(mapping.identityColumns);
    if (checked) current.add(col);
    else current.delete(col);
    if (!current.has(mapping.nameColumn)) current.add(mapping.nameColumn);
    setMapping({ ...mapping, identityColumns: [...current] });
  }

  function updateSuffixKind(kind: SuffixKind) {
    if (!mapping) return;
    if (kind === "none") {
      setMapping({ ...mapping, displaySuffix: { kind: "none" } });
    } else {
      const column =
        mapping.displaySuffix.kind !== "none"
          ? mapping.displaySuffix.column
          : (headers.find((h) => h !== mapping.nameColumn) ?? headers[0] ?? "");
      setMapping({ ...mapping, displaySuffix: { kind, column } });
    }
  }

  function updateSuffixColumn(column: string) {
    if (!mapping || mapping.displaySuffix.kind === "none") return;
    setMapping({
      ...mapping,
      displaySuffix: { kind: mapping.displaySuffix.kind, column },
    });
  }

  async function onSubmitPaste() {
    const names = pasted
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) {
      setStatus("Paste at least one name.");
      return;
    }
    const pasteRows: Row[] = names.map((n) => ({ Name: n }));
    const pasteMapping: ColumnMapping = {
      nameColumn: "Name",
      identityColumns: ["Name"],
      displaySuffix: { kind: "none" },
    };
    setSubmitting(true);
    const result = await submit(eventId, tenantSlug, pasteRows, pasteMapping);
    setSubmitting(false);
    if (result.ok) location.reload();
    else setStatus(`Add failed: ${result.message}`);
  }

  async function onSubmitUpload() {
    if (!mapping || rows.length === 0) {
      setStatus("Load a file first.");
      return;
    }
    if (!mapping.identityColumns.includes(mapping.nameColumn)) {
      setStatus("Identity columns must include the name column.");
      return;
    }
    setSubmitting(true);
    const result = await submit(eventId, tenantSlug, rows, mapping);
    setSubmitting(false);
    if (result.ok) location.reload();
    else setStatus(`Add failed: ${result.message}`);
  }

  return (
    <div className="mt-3 rounded border border-neutral-200 p-4">
      <div role="tablist" className="mb-4 flex gap-2">
        <button
          role="tab"
          aria-selected={mode === "paste"}
          type="button"
          onClick={() => {
            setMode("paste");
            setStatus(null);
          }}
          className={`rounded px-3 py-1 text-sm ${
            mode === "paste"
              ? "bg-black text-white"
              : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
          }`}
        >
          Paste names
        </button>
        <button
          role="tab"
          aria-selected={mode === "upload"}
          type="button"
          onClick={() => {
            setMode("upload");
            setStatus(null);
          }}
          className={`rounded px-3 py-1 text-sm ${
            mode === "upload"
              ? "bg-black text-white"
              : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
          }`}
        >
          Upload CSV / XLSX
        </button>
      </div>

      {mode === "paste" && (
        <div className="grid gap-3">
          <textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={6}
            placeholder="One name per line. Repeat a name to give them more entries."
            className="w-full rounded border border-neutral-300 px-3 py-2 font-mono text-sm"
          />
          <button
            type="button"
            onClick={onSubmitPaste}
            disabled={submitting}
            className="justify-self-start rounded bg-black px-4 py-2 text-white disabled:bg-neutral-400"
          >
            {submitting ? "Adding…" : "Add participants"}
          </button>
        </div>
      )}

      {mode === "upload" && (
        <div className="grid gap-3">
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
            }}
            className="text-sm"
          />

          {workbook && fileName && (
            <div className="text-xs text-neutral-500">
              {fileName} · {rows.length} row{rows.length === 1 ? "" : "s"}
            </div>
          )}

          {sheetNames.length > 1 && (
            <label className="grid gap-1 text-sm">
              <span className="text-xs text-neutral-600">Sheet</span>
              <select
                value={activeSheet}
                onChange={(e) => onChangeSheet(e.target.value)}
                className="w-full rounded border border-neutral-300 px-3 py-2"
              >
                {sheetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {mapping && headers.length > 0 && (
            <>
              <label className="grid gap-1 text-sm">
                <span className="text-xs text-neutral-600">Name column</span>
                <select
                  value={mapping.nameColumn}
                  onChange={(e) => {
                    const next = e.target.value;
                    const identity = new Set(mapping.identityColumns);
                    identity.delete(mapping.nameColumn);
                    identity.add(next);
                    updateMapping({
                      nameColumn: next,
                      identityColumns: [...identity],
                    });
                  }}
                  className="w-full rounded border border-neutral-300 px-3 py-2"
                >
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>

              <fieldset className="grid gap-1 text-sm">
                <legend className="text-xs text-neutral-600">
                  Identity columns (dedupe key)
                </legend>
                <div className="flex flex-wrap gap-3">
                  {headers.map((h) => {
                    const checked = mapping.identityColumns.includes(h);
                    const isName = h === mapping.nameColumn;
                    return (
                      <label
                        key={h}
                        className="flex items-center gap-1 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isName}
                          onChange={(e) => toggleIdentityColumn(h, e.target.checked)}
                        />
                        <span>{h}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="flex gap-3">
                <label className="flex-1 text-sm">
                  <span className="mb-1 block text-xs text-neutral-600">
                    Display suffix (privacy mask)
                  </span>
                  <select
                    value={mapping.displaySuffix.kind}
                    onChange={(e) => updateSuffixKind(e.target.value as SuffixKind)}
                    className="w-full rounded border border-neutral-300 px-3 py-2"
                  >
                    {SUFFIX_OPTIONS.map((o) => (
                      <option key={o.kind} value={o.kind}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                {mapping.displaySuffix.kind !== "none" && (
                  <label className="flex-1 text-sm">
                    <span className="mb-1 block text-xs text-neutral-600">
                      Suffix column
                    </span>
                    <select
                      value={mapping.displaySuffix.column}
                      onChange={(e) => updateSuffixColumn(e.target.value)}
                      className="w-full rounded border border-neutral-300 px-3 py-2"
                    >
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {preview.length > 0 && (
                <div className="rounded bg-neutral-50 p-3 text-xs">
                  <div className="mb-1 font-semibold text-neutral-700">
                    Preview ({contestantCount} unique contestant
                    {contestantCount === 1 ? "" : "s"})
                  </div>
                  <ul className="list-disc pl-5">
                    {preview.map((c) => (
                      <li key={c.key}>
                        {c.displayName}
                        {c.displaySuffix && (
                          <span className="text-neutral-500"> ({c.displaySuffix})</span>
                        )}
                      </li>
                    ))}
                    {contestantCount > preview.length && (
                      <li className="text-neutral-500">
                        …and {contestantCount - preview.length} more
                      </li>
                    )}
                  </ul>
                </div>
              )}

              <button
                type="button"
                onClick={onSubmitUpload}
                disabled={submitting || contestantCount === 0}
                className="justify-self-start rounded bg-black px-4 py-2 text-white disabled:bg-neutral-400"
              >
                {submitting
                  ? "Adding…"
                  : `Add ${contestantCount} unique participant${contestantCount === 1 ? "" : "s"}`}
              </button>
            </>
          )}
        </div>
      )}

      {status && <div className="mt-3 text-sm text-red-600">{status}</div>}
    </div>
  );
}
