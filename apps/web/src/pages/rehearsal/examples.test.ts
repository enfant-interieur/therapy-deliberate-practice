import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import {
  characters,
  type Character,
} from "../../components/patient-avatar/cast";
import { loadRehearsalClip } from "../../components/patient-avatar/assets";
import { sampleTrack } from "../../components/patient-avatar/articulation";
import { expression } from "../../components/patient-avatar/expression";
import { cameraCuts } from "../../components/patient-avatar/cinema";
import { readRecordedMotion } from "../../components/patient-avatar/recordedMotion";
import { recordedPhrases, followUpPhrases } from "./recordedPhrases";
import { phraseTiming } from "../../components/patient-avatar/phraseTiming";
import en from "../../locales/en/common.json";
import fr from "../../locales/fr/common.json";

afterEach(() => vi.unstubAllGlobals());

it.each(
  characters.flatMap((person) =>
    (["opening", "followUp"] as const).map((part) => ({ person, part })),
  ),
)(
  "provides a matching recording, speech and camera cues in both languages for $person $part",
  async ({ person, part }) => {
    const next = part === "followUp";
    const clips = [];
    for (const lang of ["en", "fr"] as const) {
      const path =
        "/rehearsal/" + person + "-" + lang + (next ? "-2.mp3" : ".mp3");
      const clip = readFileSync(
        new URL("../../../public" + path, import.meta.url),
      );
      expect(clip.subarray(0, 3).toString()).toBe("ID3");
      expect(clip.length).toBeLessThanOrEqual(160 * 1024);
      const request = vi
        .fn()
        .mockResolvedValue(
          new Response(clip, { headers: { "Content-Type": "audio/mpeg" } }),
        );
      vi.stubGlobal("fetch", request);
      const signal = new AbortController().signal;
      const bytes = await loadRehearsalClip(signal, person, lang, part);
      expect(request).toHaveBeenCalledExactlyOnceWith(path, {
        signal,
        mode: "same-origin",
        credentials: "omit",
        redirect: "error",
      });
      expect(bytes.type).toBe("audio/mpeg");
      expect(bytes.size).toBe(clip.length);
      const prompt = (lang === "fr" ? fr : en).rehearsal3d[
        next ? "followUps" : "stories"
      ][person];
      expect(
        Object.values(prompt).every((text) => text.trim().length > 20),
      ).toBe(true);
      const marks = (next ? followUpPhrases : recordedPhrases)[person][lang];
      const phrases = phraseTiming(
        prompt.line,
        lang,
        marks[marks.length - 1],
        marks,
      );
      const duration = marks[marks.length - 1];
      const motion = readRecordedMotion(await bytes.arrayBuffer(), duration);
      expect(motion?.poses.some((value) => value > 0.3)).toBe(true);
      expect(readRecordedMotion(bytes, duration)).toEqual(motion);
      expect(readRecordedMotion(bytes, duration + 0.5)).toBeUndefined();
      // Private training audio created from the same byte sequence is not a rehearsal asset.
      expect(readRecordedMotion(new Blob([clip]), duration)).toBeUndefined();
      // The last playing frame must already agree with the idle rig when
      // the media element dispatches "ended". Check every localized take.
      const at = sampleTrack(motion!, duration);
      const last = duration - 1 / 30;
      const pose = expression(last, at(last), true, person);
      const still = expression(0, undefined, true, person);
      expect(at(last)?.gesture?.rests.length).toBeGreaterThan(0);
      expect(Math.hypot(pose.pitch, pose.roll, pose.yaw)).toBeCloseTo(0, 5);
      for (const [key, value] of Object.entries(still.posture))
        expect(pose.posture[key]).toBeCloseTo(value, 5);
      for (const [key, value] of Object.entries(still.weights))
        expect(pose.weights[key]).toBeCloseTo(value, 5);
      const aligned = phraseTiming(prompt.line, lang, duration, motion!.levels);
      expect(aligned.length).toBe(marks.length);
      aligned.forEach((phrase, index) =>
        expect(Math.abs(phrase.end - marks[index])).toBeLessThan(0.025),
      );
      const camera = cameraCuts(motion!.levels, marks);
      expect(camera[0]).toEqual({ start: 0, view: "wide" });
      expect(camera.at(-1)?.view).toBe("close");
      for (const cut of camera.slice(1))
        expect(marks.some((time) => Math.abs(time - cut.start) < 0.025)).toBe(
          true,
        );
      expect(phrases.length).toBeGreaterThanOrEqual(3);
      expect(phrases.map((phrase) => phrase.text).join(" ")).toBe(prompt.line);
      clips.push(clip);
    }
    expect(clips[0].equals(clips[1])).toBe(false);
  },
);

it("rejects invalid choices, wrong content types and oversized recordings", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const signal = new AbortController().signal;
  await expect(
    loadRehearsalClip(signal, "../" as Character, "en"),
  ).rejects.toThrow();
  await expect(
    loadRehearsalClip(signal, "malik", "other" as "en"),
  ).rejects.toThrow();
  await expect(
    loadRehearsalClip(signal, "malik", "fr", "other" as "opening"),
  ).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  for (const response of [
    new Response("<html>"),
    new Response(new Uint8Array(160 * 1024 + 1), {
      headers: { "Content-Type": "audio/mpeg" },
    }),
  ]) {
    request.mockResolvedValueOnce(response);
    await expect(loadRehearsalClip(signal, "malik", "fr")).rejects.toThrow();
  }
});

it("rejects truncated, unrelated or inconsistent animation data", () => {
  const raw = readFileSync(
    new URL("../../../public/rehearsal/violet-en.mp3", import.meta.url),
  );
  const bytes = Uint8Array.from(raw);
  expect(readRecordedMotion(bytes.buffer, 6)).toBeUndefined();
  expect(readRecordedMotion(bytes.buffer, NaN)).toBeUndefined();
  expect(readRecordedMotion(bytes.buffer.slice(0, 100), 10.82)).toBeUndefined();
  expect(
    readRecordedMotion(new ArrayBuffer(170 * 1024), 10.82),
  ).toBeUndefined();
  for (const i of [0, 3, 8, 10, 14, 18, 20, 214]) {
    const broken = bytes.slice();
    broken[i] = 255;
    expect(readRecordedMotion(broken.buffer, 10.82)).toBeUndefined();
  }
});
