import { recordedPhrases } from "../../pages/rehearsal/recordedPhrases";
import { readFileSync } from "node:fs";
import { rehearsalClip } from "./rehearsalClip";
import { afterEach, expect, it, vi } from "vitest";
import {
  getPatientBlob,
  revokeAllBlobUrls,
  toBlobUrl,
} from "../../patientAudio/cache";
import { followNarration, speechEnvelope } from "./speechMotion";
import { patientFrames } from "./patientFrames";

const sampleRate = 16000;
const samples = new Float32Array(sampleRate * 2);
samples.fill(0.24, 0, sampleRate);
const buffer = {
  sampleRate,
  length: samples.length,
  numberOfChannels: 1,
  getChannelData: () => samples,
};
const prompt = (size = 4) =>
  toBlobUrl("prompt", new Blob([new Uint8Array(size)]));

function player(source: string) {
  return Object.assign(new EventTarget(), {
    src: source,
    currentSrc: source,
    getAttribute: () => source,
    paused: false,
    ended: false,
    seeking: false,
    currentTime: 0.5,
    duration: 2,
    readyState: 4,
  }) as unknown as HTMLAudioElement;
}

function installDecoder(decodeAudioData: () => Promise<typeof buffer>) {
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      decodeAudioData = decodeAudioData;
    },
  );
}

afterEach(() => {
  revokeAllBlobUrls();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("opens with sound, closes in silence and reproduces the pose on seek", () => {
  const at = speechEnvelope(buffer)!;
  expect(at(0.5)).toBeGreaterThan(0.9);
  expect(at(0)).toBeLessThan(at(0.05));
  expect(at(1.06)).toBeLessThan(at(1));
  for (let time = 1.2; time <= 1.8; time += 0.02) expect(at(time)).toBe(0);
  expect(at(0.5)).toEqual(at(0.7));
  expect(at(-1)).toBe(0);
  expect(at(2)).toBe(0);
  expect(
    speechEnvelope({
      ...buffer,
      numberOfChannels: 2,
      getChannelData: (i) => (i ? samples : new Float32Array(samples.length)),
    })!(0.5),
  ).toBeGreaterThan(0.9);
  expect(speechEnvelope({ ...buffer, numberOfChannels: 3 })).toBeNull();
  expect(
    speechEnvelope({ ...buffer, length: 120 * sampleRate + 1 }),
  ).toBeNull();
});

it("tracks media state, including replays and stalls, and releases the bank blob", async () => {
  const source = await prompt();
  const audio = player(source);
  const decode = vi.fn(async () => buffer);
  installDecoder(decode);
  const wave = vi.fn();
  const track = followNarration(audio, source, vi.fn(), wave);
  await vi.waitFor(() => expect(wave).toHaveBeenCalledOnce());
  expect(track.active()).toBe(true);
  expect(track.pose().energy).toBeGreaterThan(0.9);
  audio.dispatchEvent(new Event("waiting"));
  expect(track.active()).toBe(false);
  audio.dispatchEvent(new Event("playing"));
  expect(track.active()).toBe(true);
  audio.dispatchEvent(new Event("seeking"));
  expect(track.active()).toBe(false);
  audio.currentTime = 1.6;
  audio.dispatchEvent(new Event("seeked"));
  expect(track.active()).toBe(true);
  expect(track.pose().energy).toBe(0);
  Object.assign(audio, { paused: true });
  audio.dispatchEvent(new Event("pause"));
  expect(track.active()).toBe(false);
  expect(track.pose().time).toBe(1.6);
  audio.currentTime = 0.4;
  audio.dispatchEvent(new Event("seeked"));
  const frozen = track.pose();
  expect(frozen.time).toBe(0.4);
  expect(frozen.energy).toBeGreaterThan(0.9);
  expect(track.active()).toBe(false);
  Object.assign(audio, { paused: false, currentTime: 0.4 });
  audio.dispatchEvent(new Event("playing"));
  expect(track.pose().energy).toBeGreaterThan(0.9);
  expect(track.pose()).toEqual(frozen);
  expect(decode).toHaveBeenCalledTimes(1);
  Object.assign(audio, { ended: true });
  audio.dispatchEvent(new Event("ended"));
  expect(track.active()).toBe(false);
  expect(track.pose()).toEqual({
    time: 0,
    cameraTime: 0.4,
    energy: 0,
    motion: undefined,
  });
  track.dispose();
  revokeAllBlobUrls();
  expect(getPatientBlob(source)).toBeUndefined();
});

it("survives outgoing media events while a reused player loads the next prompt", async () => {
  const source = await prompt();
  const audio = player(source);
  Object.assign(audio, {
    currentSrc: "blob:previous",
    duration: NaN,
    readyState: 0,
  });
  const decode = vi.fn(async () => buffer);
  installDecoder(decode);
  const states = vi.fn();
  const track = followNarration(audio, source, vi.fn(), vi.fn(), {
    onState: states,
  });
  audio.dispatchEvent(new Event("emptied"));
  audio.dispatchEvent(new Event("durationchange"));
  expect(track.active()).toBe(false);
  expect(decode).not.toHaveBeenCalled();
  Object.assign(audio, { currentSrc: source, duration: 2, readyState: 4 });
  audio.dispatchEvent(new Event("loadedmetadata"));
  audio.dispatchEvent(new Event("canplay"));
  await vi.waitFor(() => expect(states).toHaveBeenLastCalledWith("synced"));
  expect(decode).toHaveBeenCalledOnce();
  expect(track.pose().energy).toBeGreaterThan(0.9);
  track.dispose();
});

it("uses the selected rehearsal clip's animation without a second read or a decoder", () => {
  const audioBytes = readFileSync(
    new URL("../../../public/rehearsal/violet-en.mp3", import.meta.url),
  );
  const clip = rehearsalClip(Uint8Array.from(audioBytes).buffer);
  const read = vi.spyOn(clip, "arrayBuffer");
  const source = toBlobUrl("rehearsal", clip);
  const audio = player(source);
  Object.assign(audio, { duration: recordedPhrases.violet.en.at(-1) });
  const onState = vi.fn();
  const wave = vi.fn();
  const track = followNarration(audio, source, vi.fn(), wave, {
    rehearsal: true,
    onState,
  });
  expect(onState).toHaveBeenLastCalledWith("synced");
  expect(wave).toHaveBeenCalledOnce();
  expect(read).not.toHaveBeenCalled();
  expect(track.pose().motion).toBeDefined();
  track.dispose();
});
it.each(["source change", "opt out", "timeout", "error"])(
  "drops a late result after %s",
  async (reason) => {
    const source = await prompt();
    const audio = player(source);
    let finish!: (value: typeof buffer) => void;
    const pending = new Promise<typeof buffer>((resolve) => {
      finish = resolve;
    });
    const decode = vi.fn(() => pending);
    installDecoder(decode);
    const wave = vi.fn();
    vi.useFakeTimers();
    const track = followNarration(audio, source, vi.fn(), wave);
    await vi.advanceTimersByTimeAsync(1);
    expect(decode).toHaveBeenCalledOnce();
    if (reason === "source change") audio.src = "blob:next";
    if (reason === "opt out") track.dispose();
    if (reason === "error") audio.dispatchEvent(new Event("error"));
    if (reason === "timeout") await vi.advanceTimersByTimeAsync(5001);
    finish(buffer);
    await pending;
    expect(wave).not.toHaveBeenCalled();
    expect(track.pose().energy).toBe(0);
    track.dispose();
  },
);

it("ignores unsupported, oversized and non-bank sources without affecting the player", async () => {
  const decode = vi.fn(async () => buffer);
  installDecoder(decode);
  const source = await prompt();
  const audio = player(source);
  Object.assign(audio, { duration: 120.1 });
  followNarration(audio, source, vi.fn(), vi.fn()).dispose();
  revokeAllBlobUrls();
  const big = await prompt(6 * 1024 * 1024 + 1);
  for (const url of [big, "/api/v1/tts/fallback", "blob:not-in-bank"]) {
    const media = player(url);
    const track = followNarration(media, url, vi.fn(), vi.fn());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(track.active()).toBe(true);
    expect(track.pose().energy).toBe(0);
    track.dispose();
  }
  expect(decode).not.toHaveBeenCalled();
});

it("coalesces resize and media events, caps every rolling second, and stops when idle, offscreen or hidden", () => {
  let screen = true,
    documentVisible = true,
    playing = true;
  let time = 0;
  const pending = new Map<number, FrameRequestCallback>();
  const draws: number[] = [];
  let id = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    pending.set(++id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (key: number) => pending.delete(key));
  const loop = patientFrames(
    () => screen && documentVisible,
    () => playing,
    () => draws.push(time),
  );
  const display = () => {
    const callbacks = Array.from(pending.values());
    pending.clear();
    callbacks.forEach((cb) => cb(time));
  };
  for (let i = 0; i < 360; i++) {
    time = Math.round((i * 10000) / 120) / 10;
    loop.request();
    loop.request();
    expect(pending.size).toBe(1);
    display();
  }
  expect(draws.length).toBeGreaterThanOrEqual(87);
  for (const start of draws)
    expect(
      draws.filter((t) => t >= start && t < start + 1000).length,
    ).toBeLessThanOrEqual(30);
  const n = draws.length;
  screen = false;
  loop.request();
  expect(pending.size).toBe(0);
  screen = true;
  documentVisible = false;
  loop.request();
  display();
  expect(draws).toHaveLength(n);
  documentVisible = true;
  time = 4000;
  loop.request();
  display();
  expect(draws).toHaveLength(n + 1);
  playing = false;
  time = 4100;
  display();
  expect(pending.size).toBe(0);
  loop.request();
  loop.dispose();
  expect(pending.size).toBe(0);
});
