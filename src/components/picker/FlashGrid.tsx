import { useEffect, useRef, useState } from "react";

interface Displayable {
  key: string;
  displayName: string;
  displaySuffix: string;
}

interface Tile {
  name: string;
  suffix: string;
  landed: boolean;
}

export interface FlashGridProps {
  pool: Displayable[];
  winners: Displayable[];
  onDone: () => void;
}

const CYCLE_INTERVAL_MS = 60;
const CYCLE_DURATION_MS = 3000;
const STAGGER_MS = 100;

function gridShape(n: number): { cols: number; rows: number } {
  if (n <= 5) return { cols: Math.max(1, n), rows: 1 };
  const cols = 5;
  return { cols, rows: Math.ceil(n / cols) };
}

function randomFrom<T>(arr: T[]): T | undefined {
  if (arr.length === 0) return undefined;
  return arr[Math.floor(Math.random() * arr.length)];
}

export function FlashGrid({ pool, winners, onDone }: FlashGridProps) {
  const [tiles, setTiles] = useState<Tile[]>(() =>
    winners.map(() => ({ name: "", suffix: "", landed: false })),
  );
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const samplePool = pool.length > 0 ? pool : winners;
    const intervals = winners.map((_, i) =>
      setInterval(() => {
        setTiles((prev) =>
          prev.map((t, idx) => {
            if (idx !== i || t.landed) return t;
            const sample = randomFrom(samplePool);
            return sample
              ? { name: sample.displayName, suffix: sample.displaySuffix, landed: false }
              : t;
          }),
        );
      }, CYCLE_INTERVAL_MS),
    );

    const landTimers = winners.map((winner, i) =>
      setTimeout(
        () => {
          clearInterval(intervals[i]);
          setTiles((prev) =>
            prev.map((t, idx) =>
              idx === i
                ? { name: winner.displayName, suffix: winner.displaySuffix, landed: true }
                : t,
            ),
          );
          if (i === winners.length - 1) {
            setTimeout(() => onDoneRef.current(), 400);
          }
        },
        CYCLE_DURATION_MS + i * STAGGER_MS,
      ),
    );

    return () => {
      intervals.forEach(clearInterval);
      landTimers.forEach(clearTimeout);
    };
  }, [winners, pool]);

  const { cols, rows } = gridShape(winners.length);

  return (
    <div
      className="grid gap-4"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
      }}
    >
      {tiles.map((t, i) => (
        <div
          key={i}
          className={`flex min-h-32 flex-col items-center justify-center rounded-xl border-2 p-6 text-center transition-colors ${
            t.landed
              ? "border-amber-400 bg-amber-50"
              : "border-neutral-300 bg-white"
          }`}
        >
          <div
            className={`text-3xl font-semibold ${t.landed ? "text-neutral-900" : "text-neutral-500"}`}
          >
            {t.name || "…"}
          </div>
          {t.suffix && (
            <div className="mt-1 text-sm text-neutral-500">({t.suffix})</div>
          )}
        </div>
      ))}
    </div>
  );
}
