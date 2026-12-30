import { speechPauses } from "./phraseTiming";

// Only acoustic timing drives the performance. These are acting cues, not an
// interpretation of the speaker's state. Keep them independent of visemes.
export type Gesture = {
  breath: number;
  rests: readonly number[];
  remaining: number;
};

function smooth(t: number) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export function speechGestures(levels: Float32Array, duration: number) {
  const { pauses, voiced } = speechPauses(levels);
  const breaths: { start: number; peak: number; amount: number }[] = [];
  const rests: number[] = [];
  let last = -Infinity;
  for (const { position, width, voiced: before } of pauses) {
    // Exclude consonant closures, short hesitations and closely spaced gaps.
    if (
      width < 26 ||
      before < 44 ||
      voiced - before < 24 ||
      position - last < 1.6
    )
      continue;
    const end = position + width / 200;
    if (end > duration - 0.48) continue;
    const peak = end - 0.045;
    breaths.push({
      start: peak - Math.min(0.72, width / 100 + 0.04),
      peak,
      amount: 0.42 + 0.4 * smooth((width - 26) / 35),
    });
    rests.push(position);
    last = position;
  }
  // Sample against the audio clock. Scrubbing and replay produce identical
  // poses, and the stage never needs its own timer after the audio ends.
  return (time: number): Gesture => {
    let breath = 0;
    for (const { start, peak, amount } of breaths) {
      if (time < start) break;
      if (time > peak + 0.97) continue;
      breath = Math.max(
        breath,
        amount *
          smooth((time - start) / (peak - start)) *
          (1 - smooth((time - peak) / 0.97)),
      );
    }
    return { breath, rests, remaining: Math.max(0, duration - time) };
  };
}
