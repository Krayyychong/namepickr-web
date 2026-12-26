import type { Contestant, PickerState, PresetRule, Prize } from "./types.js";

export function getPresetNamesForPrize(prize: Prize, rules: PresetRule[]): string[] {
  const haystack = ((prize.name ?? "") + " " + (prize.description ?? "")).toLowerCase();
  const out: string[] = [];
  for (const rule of rules) {
    if (haystack.includes(rule.matchPrize.toLowerCase())) {
      out.push(...rule.names);
    }
  }
  return out;
}

function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

export function findContestantByDisplayName(
  state: PickerState,
  name: string,
): Contestant | undefined {
  const target = normalize(name);
  return state.contestants.find((c) => normalize(c.displayName) === target);
}
