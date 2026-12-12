import { afterEach, expect, it, vi } from "vitest";
import { listeningSections, watchSection } from "./listeningSections";

afterEach(() => vi.useRealTimers());

it("splits at sustained quiet gaps, skips silent ends and ignores tiny fragments", () => {
  const pulse = (t: number) =>
    Number((t > 1 && t < 2) || (t >= 3 && t < 5) || (t >= 5.2 && t < 6));
  const parts = listeningSections(pulse, 8);
  expect(parts).toEqual([
    { start: 0, end: 2.5 },
    { start: 2.5, end: 8 },
  ]);
  expect(listeningSections(() => 0, 8)).toEqual([]);
  expect(listeningSections(() => 1, 4)).toEqual([]);
  expect(listeningSections((t) => Number(t < 0.1 || t > 2), 6)).toEqual([]);
  expect(listeningSections(pulse, 121)).toEqual([]);
  const many = listeningSections((t) => Number(Math.floor(t) % 2 === 0), 30);
  expect(many).toHaveLength(6);
  expect(many.at(-1)?.end).toBe(30);
  expect(many.every((p) => p.end - p.start >= 1)).toBe(true);
});

function setup() {
  vi.useFakeTimers();
  const pause = vi.fn(),
    done = vi.fn();
  const audio = Object.assign(new EventTarget(), {
    readyState: 4,
    paused: false,
    currentTime: 2,
    seeking: false,
    playbackRate: 1,
    duration: 10,
    pause,
  });
  let current = true;
  const cancel = watchSection(
    audio as unknown as HTMLAudioElement,
    { start: 2, end: 5 },
    () => current,
    done,
  );
  const send = (name: string) => audio.dispatchEvent(new Event(name));
  send("seeking");
  send("seeked");
  send("playing");
  return {
    audio,
    send,
    pause,
    done,
    cancel,
    replace: () => {
      current = false;
    },
  };
}

it("follows the media clock across buffering and rate changes, then stops once", () => {
  const { audio, send, pause, done } = setup();
  audio.readyState = 2;
  send("waiting");
  vi.advanceTimersByTime(5000);
  expect(pause).not.toHaveBeenCalled();
  audio.readyState = 4;
  audio.currentTime = 3;
  send("playing");
  audio.playbackRate = 1.25;
  send("ratechange");
  vi.advanceTimersByTime(1599);
  expect(pause).not.toHaveBeenCalled();
  audio.currentTime = 5;
  vi.advanceTimersByTime(1);
  send("playing");
  vi.advanceTimersByTime(5000);
  expect(pause).toHaveBeenCalledOnce();
  expect(done).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["seeking", "pause", "dispose", "replacement", "emptied"])(
  "cancels section timing on %s",
  (event) => {
    const { audio, send, pause, replace, cancel } = setup();
    if (event === "dispose") cancel();
    else if (event === "replacement") replace();
    else {
      if (event === "pause") audio.paused = true;
      send(event);
    }
    audio.currentTime = 5.5;
    audio.paused = false;
    vi.advanceTimersByTime(4000);
    expect(pause).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  },
);
