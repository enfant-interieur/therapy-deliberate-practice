import type { Framing } from "./camera";
import { speechPauses } from "./phraseTiming";

export type CameraMode = Framing | "cinema";
export type Cut = {
  start: number;
  view: "wide" | "medium" | "close";
};

const hold = 1.85;

// A quiet stretch between spoken sounds is a candidate for an edit.
// Only use a pause with enough time for the shots on either side.
export function cameraCuts(
  levels: Float32Array,
  recorded?: readonly number[],
): Cut[] {
  const duration = levels.length / 100;
  if (duration < 2 * hold || duration > 120) return [];
  const choices: { time: number; width: number }[] = [];
  const { pauses } = speechPauses(levels);
  for (const pause of pauses) {
    const width = pause.width / 100,
      time = pause.position;
    if (width < 0.18 || time < hold || duration - time < hold) continue;
    // The public examples have reviewed sentence timings. Avoid minor
    // hesitations and commas even where the surrounding speech is quiet.
    if (recorded && !recorded.some((mark) => Math.abs(time - mark) < 0.08))
      continue;
    choices.push({ time, width });
  }
  if (!choices.length) return [];
  const pick = (fraction: number, after = 0) => {
    let at: number | undefined,
      best = Infinity;
    for (const { time, width } of choices) {
      if (time < after + hold) continue;
      const score =
        Math.abs(time - duration * fraction) - Math.min(width, 0.6) * 0.55;
      if (score < best) {
        best = score;
        at = time;
      }
    }
    return at;
  };
  const first = pick(duration >= 3 * hold ? 0.31 : 0.48);
  if (first === undefined) return [];
  const shots: Cut[] = [
    { start: 0, view: "wide" },
    { start: first, view: "medium" },
  ];
  // Keep the closing shot for the last thought. Limit the total number
  // of cuts even in long recordings so the learner can study the face.
  const last = pick(0.7, first);
  if (last !== undefined && last >= duration * 0.5) {
    shots.push({ start: last, view: "close" });
  } else {
    shots[1] = {
      start: pick(0.49) ?? first,
      view: duration >= 7.5 ? "close" : "medium",
    };
  }
  return shots;
}

export function shotAt(cuts: readonly Cut[], time: number) {
  if (!cuts.length) return;
  for (let i = cuts.length - 1; i > 0; i--)
    if (time >= cuts[i].start) return cuts[i];
  return cuts[0];
}
