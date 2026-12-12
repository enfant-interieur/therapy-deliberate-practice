// A single scheduled callback coalesces playback, layout and visibility events.
// Advance along a 30 Hz clock so fractional display timestamps don't accumulate
// a missed frame on every other refresh. Never replay missed frames in a burst.
export function patientFrames(
  visible: () => boolean,
  active: () => boolean,
  paint: () => void,
) {
  const interval = 1000 / 30;
  const recent: number[] = [];
  let due = 0;
  let frame: number | undefined;
  let disposed = false;
  const request = () => {
    if (disposed || !visible()) {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      return;
    }
    if (frame === undefined) frame = requestAnimationFrame(tick);
  };
  const tick = (now: number) => {
    frame = undefined;
    if (disposed || !visible()) return;
    while (recent.length && now - recent[0] >= 1000) recent.shift();
    const last = recent[recent.length - 1];
    if (
      recent.length >= 30 ||
      now + 0.25 < due ||
      (last !== undefined && now - last < interval - 0.5)
    ) {
      request();
      return;
    }
    due = Math.max(due + interval, now + interval - 0.25);
    recent.push(now);
    paint();
    if (active()) request();
  };
  return {
    request,
    dispose() {
      disposed = true;
      request();
    },
  };
}
