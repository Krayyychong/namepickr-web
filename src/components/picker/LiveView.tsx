import { useMemo, useState } from "react";

import { FlashGrid } from "./FlashGrid.js";

interface ContestantLite {
  key: string;
  displayName: string;
  displaySuffix: string;
  prizeWonId: string | null;
}

interface EntryLite {
  id: string;
  contestantKey: string;
}

export interface LiveViewProps {
  eventId: string;
  tenantSlug: string | null;
  prizeName: string;
  prizeDescription: string;
  prizeQuantity: number;
  drawnSoFar: number;
  defaultBatchSize: number;
  prizeIndex: number;
  totalPrizes: number;
  contestants: ContestantLite[];
  entries: EntryLite[];
}

type Phase = "idle" | "drawing" | "awaiting_continue";

interface DrawResponse {
  ok: true;
  data: {
    winners: { contestantKey: string }[];
    poolExhausted: boolean;
    prizeComplete: boolean;
  };
}

function withTenant(path: string, tenantSlug: string | null): string {
  return tenantSlug ? `${path}?tenant=${tenantSlug}` : path;
}

export function LiveView(props: LiveViewProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [winners, setWinners] = useState<ContestantLite[]>([]);
  const [prizeComplete, setPrizeComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remaining = props.prizeQuantity - props.drawnSoFar;
  const batchSize = Math.min(props.defaultBatchSize, remaining);

  const contestantsByKey = useMemo(() => {
    const m = new Map<string, ContestantLite>();
    for (const c of props.contestants) m.set(c.key, c);
    return m;
  }, [props.contestants]);

  const cyclePool = useMemo(() => {
    const seen = new Set<string>();
    const out: ContestantLite[] = [];
    for (const e of props.entries) {
      const c = contestantsByKey.get(e.contestantKey);
      if (!c || c.prizeWonId) continue;
      if (seen.has(c.key)) continue;
      seen.add(c.key);
      out.push(c);
    }
    return out;
  }, [props.entries, contestantsByKey]);

  async function onDraw() {
    if (phase !== "idle") return;
    setPhase("drawing");
    setError(null);
    setWinners([]);
    try {
      const res = await fetch(
        withTenant(`/api/events/${props.eventId}/draws`, props.tenantSlug),
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ batchSize }),
        },
      );
      const body = (await res.json()) as DrawResponse | { error: { message: string } };
      if (!res.ok || !("ok" in body) || !body.ok) {
        const message =
          "error" in body ? body.error.message : `HTTP ${res.status}`;
        setError(message);
        setPhase("idle");
        return;
      }
      const mapped = body.data.winners
        .map((w) => contestantsByKey.get(w.contestantKey))
        .filter((c): c is ContestantLite => Boolean(c));
      setWinners(mapped);
      setPrizeComplete(body.data.prizeComplete);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
      setPhase("idle");
    }
  }

  function onAnimationDone() {
    setPhase("awaiting_continue");
  }

  function onContinue() {
    location.reload();
  }

  const isFinalPrize = props.prizeIndex + 1 >= props.totalPrizes;
  const continueLabel = prizeComplete
    ? isFinalPrize
      ? "✓ FINISH EVENT"
      : "✓ NEXT PRIZE →"
    : "✓ CONTINUE →";

  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-between gap-8">
      <div className="w-full text-center">
        <div className="text-xs uppercase tracking-widest text-neutral-500">
          Prize {props.prizeIndex + 1} of {props.totalPrizes} · Batch{" "}
          {props.drawnSoFar / batchSize + 1}
        </div>
        <h2 className="mt-2 text-4xl font-bold uppercase">{props.prizeName}</h2>
        {props.prizeDescription && (
          <p className="mt-2 text-neutral-600">{props.prizeDescription}</p>
        )}
        <div className="mt-2 text-sm text-neutral-500">
          {remaining} of {props.prizeQuantity} remaining
        </div>
      </div>

      <div className="w-full">
        {phase === "idle" && (
          <div className="flex min-h-48 items-center justify-center text-neutral-400">
            Ready to draw {batchSize} winner{batchSize === 1 ? "" : "s"}
          </div>
        )}
        {phase === "drawing" && winners.length > 0 && (
          <FlashGrid
            pool={cyclePool}
            winners={winners}
            onDone={onAnimationDone}
          />
        )}
        {phase === "awaiting_continue" && (
          <FlashGrid
            pool={cyclePool}
            winners={winners}
            onDone={() => {
              /* already done */
            }}
          />
        )}
      </div>

      <div className="flex flex-col items-center gap-3">
        {error && <div className="text-sm text-red-600">{error}</div>}
        {phase === "idle" && (
          <button
            type="button"
            onClick={onDraw}
            disabled={remaining === 0}
            className="rounded bg-black px-8 py-4 text-lg font-bold uppercase tracking-wider text-white disabled:bg-neutral-400"
          >
            {remaining === 0 ? "No winners left" : `▶ DRAW NEXT ${batchSize}`}
          </button>
        )}
        {phase === "drawing" && (
          <button
            type="button"
            disabled
            className="rounded bg-neutral-400 px-8 py-4 text-lg font-bold uppercase tracking-wider text-white"
          >
            DRAWING…
          </button>
        )}
        {phase === "awaiting_continue" && (
          <button
            type="button"
            onClick={onContinue}
            className="rounded bg-emerald-600 px-8 py-4 text-lg font-bold uppercase tracking-wider text-white hover:bg-emerald-700"
          >
            {continueLabel}
          </button>
        )}
      </div>
    </div>
  );
}
