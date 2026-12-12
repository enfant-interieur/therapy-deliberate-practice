// A single scheduled callback coalesces playback, layout and visibility events.
// Advance along a 30 Hz clock so fractional display timestamps don't accumulate
// a missed frame on every other refresh. Never replay missed frames in a burst.
export function patientFrames(
  visible: () => boolean,
  active: () => boolean,
  paint: (now: number) => void,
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
    paint(now);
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

// Consider only uninterrupted playback. Never resize the layout or redraw
// hidden frames. A stall should neither blur a fast device nor trigger churn.
export function adaptiveResolution() {
  const scales = [1, 0.8, 0.64];
  let index = 0;
  let previous: number | undefined;
  let count = 0,
    slow = 0,
    stable = 0;
  let lastChange = -Infinity;
  function reset() {
    previous = undefined;
    count = slow = stable = 0;
  }
  return {
    reset,
    get scale() {
      return scales[index];
    },
    observe(now: number) {
      const elapsed = now - (previous ?? now);
      if (elapsed <= 0 || elapsed > 250) {
        reset();
        previous = now;
        return false;
      }
      previous = now;
      count++;
      if (elapsed > 44) slow++;
      stable = elapsed < 40 ? stable + 1 : 0;
      if (count === 12 && slow >= 8 && index < scales.length - 1) index++;
      else if (stable >= 90 && now - lastChange >= 4500 && index > 0) index--;
      else {
        if (count === 12) count = slow = 0;
        return false;
      }
      lastChange = now;
      count = slow = stable = 0;
      return true;
    },
  };
}
