export type Phrase = { text: string; start: number; end: number };

const minimum = 0.48;

function sentences(text: string, language: string) {
  // Work from the prompt as written. Preserve accents, quotes and line breaks.
  if (!text || text.length > 3600) return [];
  const lang = language.toLowerCase().split(/[-_]/)[0];
  if (lang !== "fr" && lang !== "en") return [];
  const chunks =
    typeof Intl.Segmenter === "function"
      ? Array.from(
          new Intl.Segmenter(lang, { granularity: "sentence" }).segment(text),
          (part) => part.segment,
        )
      : text.split(/(?<=[.!?…])(?=\s)/u);
  const lines: string[] = [];
  for (const chunk of chunks) {
    if (!chunk.trim()) continue;
    const prev = lines[lines.length - 1];
    if (
      prev &&
      /\b(?:Mr|Ms|Mrs|Dr|Drs|Prof|M|Mme|Mlle|St|Ste)\.\s*$/iu.test(prev)
    )
      lines[lines.length - 1] += chunk;
    else lines.push(chunk);
  }
  return lines.map((line) => line.trim());
}

// One frame is 10 ms. Omit leading and trailing silence. Both the
// phrase player and camera sample precisely the same quiet intervals.
export function speechPauses(levels: Float32Array) {
  const pauses: { position: number; width: number; voiced: number }[] = [];
  let voiced = 0;
  for (let i = 0; i < levels.length;) {
    if (levels[i] > 0.065) {
      voiced++;
      i++;
      continue;
    }
    const start = i;
    while (i < levels.length && levels[i] <= 0.065) i++;
    if (i === start) return { pauses: [], voiced: 0 }; // Non-finite reading.
    if (start && i < levels.length && i - start >= 12) {
      pauses.push({ position: (start + i) / 200, width: i - start, voiced });
    }
  }
  return { pauses, voiced };
}

// Estimate relative sentence durations from spoken characters and then
// look for real breaks. Withhold replay if a pause cannot be matched.
function pauseMarks(lines: string[], levels: Float32Array, duration: number) {
  if (Math.abs(duration - levels.length / 100) > 0.18) return [];
  const { pauses, voiced } = speechPauses(levels);
  if (voiced < 30 * lines.length || pauses.length < lines.length - 1) return [];
  const weights = lines.map(
    (line) => line.match(/[\p{L}\p{N}]/gu)?.length ?? 0,
  );
  if (weights.some((weight) => !weight)) return [];
  const scale = voiced / weights.reduce((a, b) => a + b, 0);
  const marks: number[] = [];
  let target = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    target += weights[i] * scale;
    const tolerance = Math.min(
      130,
      Math.max(34, Math.min(weights[i], weights[i + 1]) * scale * 0.42),
    );
    let best: number | undefined;
    let bestScore = -Infinity;
    for (const pause of pauses) {
      if (pause.position < (marks[marks.length - 1] ?? 0) + minimum) continue;
      const distance = Math.abs(pause.voiced - target);
      if (distance > tolerance) continue;
      const score = Math.min(45, pause.width) / 45 - distance / tolerance;
      if (score > bestScore) {
        best = pause.position;
        bestScore = score;
      }
    }
    if (best === undefined) return [];
    marks.push(best);
  }
  marks.push(duration);
  return marks;
}

export function phraseTiming(
  text: string,
  language: string,
  duration: number,
  timing: Float32Array | readonly number[] | null,
): Phrase[] {
  if (
    !timing ||
    !Number.isFinite(duration) ||
    duration < minimum * 2 ||
    duration > 120
  )
    return [];
  const lines = sentences(text, language);
  if (
    lines.length < 2 ||
    lines.length > 32 ||
    lines.some((line) => line.length > 140)
  )
    return [];
  const ends =
    timing instanceof Float32Array
      ? pauseMarks(lines, timing, duration)
      : timing;
  if (
    ends.length !== lines.length ||
    Math.abs(ends[ends.length - 1] - duration) > 0.18
  )
    return [];
  const result: Phrase[] = [];
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    const end = i === lines.length - 1 ? duration : ends[i];
    if (!Number.isFinite(ends[i]) || end - start < minimum) return [];
    result.push({ text: lines[i], start, end });
    start = end;
  }
  return result;
}
