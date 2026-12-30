import type { Phrase } from "./phraseTiming";

// Treat the media clock as authoritative. Reading currentTime again on each
// wake handles buffering, slower playback and mid-phrase speed changes.
// The player is shared with the normal transport, including native controls.
export function stopAfterPhrase(
  player: HTMLAudioElement,
  phrase: Phrase,
  source: string,
) {
  const events = [
    "playing",
    "timeupdate",
    "seeked",
    "seeking",
    "ratechange",
    "pause",
    "ended",
    "error",
  ];
  let timer: number | undefined;
  const cancel = () => {
    window.clearTimeout(timer);
    events.forEach((type) => player.removeEventListener(type, check));
  };
  function check(event?: Event) {
    window.clearTimeout(timer);
    if (player.getAttribute("src") !== source || player.error || player.ended)
      return cancel();
    if (player.paused) {
      if (event?.type === "pause") cancel();
      return;
    }
    // Let native seeking take over. The initial seek belongs to this replay.
    if (
      event?.type === "seeking" &&
      Math.abs(player.currentTime - phrase.start) > 0.1
    )
      return cancel();
    if (player.seeking || !(player.playbackRate > 0)) return;
    const remaining = phrase.end - player.currentTime;
    if (remaining <= 0.025) {
      cancel();
      player.pause();
      // Hold the caption in the silence on this side of the boundary.
      player.currentTime = phrase.end - 0.035;
      return;
    }
    timer = window.setTimeout(
      check,
      Math.max(16, ((remaining - 0.02) * 1000) / player.playbackRate),
    );
  }
  events.forEach((type) => player.addEventListener(type, check));
  check();
  return cancel;
}
