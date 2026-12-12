export type ListeningSection = { start: number; end: number };

// Use the already decoded patient voice. These are acoustic breaks, not
// word boundaries. Keep only times and never return a fragment of silence.
export function listeningSections(
  energy: (time: number) => number,
  duration: number,
): ListeningSection[] {
  if (!Number.isFinite(duration) || duration < 2 || duration > 120) return [];
  const gaps: { at: number; length: number; voiced: number }[] = [];
  let last = -1;
  let voiced = 0;
  for (let i = 0; i < Math.ceil(duration * 50); i++) {
    if (energy(i / 50) < 0.08) continue;
    // Sixteen consecutive quiet 20 ms samples leave room to stop mid-gap.
    if (last >= 0 && i - last > 16) {
      gaps.push({ at: (last + 1 + i) / 100, length: i - last - 1, voiced });
    }
    voiced++;
    last = i;
  }

  // Prefer longer pauses, keeping at least one second and 240 ms of
  // audible material in each part. Limit the number of choices on phones.
  const cuts = [
    { at: 0, voiced: 0 },
    { at: duration, voiced },
  ];
  for (const gap of gaps.sort((a, b) => b.length - a.length)) {
    if (cuts.length === 7) break;
    if (
      cuts.every(
        (cut) =>
          Math.abs(cut.at - gap.at) >= 1 &&
          Math.abs(cut.voiced - gap.voiced) >= 12,
      )
    )
      cuts.push(gap);
  }
  if (cuts.length < 3) return [];
  cuts.sort((a, b) => a.at - b.at);
  return cuts.slice(1).map(({ at }, i) => ({ start: cuts[i].at, end: at }));
}

// The scene and player can mount independently. Announce only cue times on
// their shared audio element, without a second decoder or global state.
export const sectionsReady = "patient-sections-ready";

export function watchSection(
  player: HTMLAudioElement,
  section: ListeningSection,
  current: () => boolean,
  finished: () => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let starting = true;
  let cancelled = false;

  const clean = () => {
    cancelled = true;
    clearTimeout(timer);
    for (const event of events) player.removeEventListener(event, update);
  };

  function update(event?: Event) {
    clearTimeout(timer);
    if (cancelled) return;
    const type = event?.type;
    const externalSeek =
      type === "seeking" &&
      (!starting || Math.abs(player.currentTime - section.start) > 0.1);
    if (
      externalSeek ||
      !current() ||
      player.paused ||
      player.ended ||
      player.error ||
      type === "emptied" ||
      type === "abort"
    ) {
      clean();
      finished();
      return;
    }
    if (type === "seeked" || type === "playing") starting = false;
    if (player.seeking || player.readyState < 3 || player.playbackRate <= 0)
      return;
    // The final part uses the normal ended path. Re-evaluate after stalls,
    // rate changes and time updates rather than timing the original duration.
    if (section.end >= player.duration - 0.02) return;
    const left = section.end - player.currentTime;
    if (left <= 0.008) {
      clean();
      player.pause();
      finished();
      return;
    }
    timer = setTimeout(
      update,
      Math.max(10, (left * 1000) / player.playbackRate),
    );
  }

  const events = [
    "seeking",
    "seeked",
    "timeupdate",
    "playing",
    "ratechange",
    "waiting",
    "pause",
    "error",
    "ended",
    "emptied",
    "abort",
  ];
  for (const event of events) player.addEventListener(event, update);
  return clean;
}
