import { useMemo, useState } from "react";

import { extractNames, parseSheet, type ParsedSheet } from "../../lib/participants/parse.js";

export interface ParticipantUploadProps {
  eventId: string;
  tenantSlug: string | null;
  canEdit: boolean;
}

type Mode = "paste" | "upload";

function withTenant(path: string, tenantSlug: string | null): string {
  return tenantSlug ? `${path}?tenant=${tenantSlug}` : path;
}

async function submitNames(
  eventId: string,
  tenantSlug: string | null,
  names: string[],
): Promise<{ ok: true } | { ok: false; message: string }> {
  const res = await fetch(
    withTenant(`/api/events/${eventId}/participants`, tenantSlug),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ names }),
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
  const [parsed, setParsed] = useState<ParsedSheet | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [nameColumn, setNameColumn] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const previewNames = useMemo(() => {
    if (!parsed) return [] as string[];
    return extractNames(parsed, nameColumn).slice(0, 5);
  }, [parsed, nameColumn]);

  const totalExtracted = useMemo(() => {
    if (!parsed) return 0;
    return extractNames(parsed, nameColumn).length;
  }, [parsed, nameColumn]);

  if (!canEdit) return null;

  async function onFile(file: File) {
    setStatus(null);
    try {
      const bytes = await file.arrayBuffer();
      const result = parseSheet(bytes);
      setParsed(result);
      setFileName(file.name);
      setNameColumn(0);
    } catch (err) {
      setStatus(
        `Could not read file: ${err instanceof Error ? err.message : "unknown"}`,
      );
      setParsed(null);
      setFileName(null);
    }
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
    setSubmitting(true);
    const result = await submitNames(eventId, tenantSlug, names);
    setSubmitting(false);
    if (result.ok) {
      location.reload();
    } else {
      setStatus(`Add failed: ${result.message}`);
    }
  }

  async function onSubmitUpload() {
    if (!parsed) {
      setStatus("Pick a file first.");
      return;
    }
    const names = extractNames(parsed, nameColumn);
    if (names.length === 0) {
      setStatus("Chosen column has no non-empty values.");
      return;
    }
    setSubmitting(true);
    const result = await submitNames(eventId, tenantSlug, names);
    setSubmitting(false);
    if (result.ok) {
      location.reload();
    } else {
      setStatus(`Add failed: ${result.message}`);
    }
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
          {parsed && (
            <>
              <div className="text-xs text-neutral-500">
                {fileName} · {parsed.rows.length} row
                {parsed.rows.length === 1 ? "" : "s"}
              </div>
              {parsed.headers.length === 0 ? (
                <div className="text-sm text-red-600">
                  File looks empty or has no header row.
                </div>
              ) : (
                <>
                  <label className="grid gap-1 text-sm">
                    <span className="text-xs text-neutral-600">Name column</span>
                    <select
                      value={nameColumn}
                      onChange={(e) => setNameColumn(Number(e.target.value))}
                      className="w-full rounded border border-neutral-300 px-3 py-2"
                    >
                      {parsed.headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `Column ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="rounded bg-neutral-50 p-3 text-xs">
                    <div className="mb-1 font-semibold text-neutral-700">
                      Preview ({totalExtracted} total)
                    </div>
                    <ul className="list-disc pl-5">
                      {previewNames.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                      {totalExtracted > previewNames.length && (
                        <li className="text-neutral-500">
                          …and {totalExtracted - previewNames.length} more
                        </li>
                      )}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={onSubmitUpload}
                    disabled={submitting || totalExtracted === 0}
                    className="justify-self-start rounded bg-black px-4 py-2 text-white disabled:bg-neutral-400"
                  >
                    {submitting ? "Adding…" : `Add ${totalExtracted} participants`}
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}

      {status && <div className="mt-3 text-sm text-red-600">{status}</div>}
    </div>
  );
}
