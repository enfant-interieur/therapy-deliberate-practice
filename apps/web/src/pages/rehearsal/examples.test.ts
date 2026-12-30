import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import {
  characters,
  type Character,
} from "../../components/patient-avatar/cast";
import { loadRehearsalClip } from "../../components/patient-avatar/assets";
import { recordedPhrases } from "./recordedPhrases";
import { phraseTiming } from "../../components/patient-avatar/phraseTiming";
import en from "../../locales/en/common.json";
import fr from "../../locales/fr/common.json";

afterEach(() => vi.unstubAllGlobals());

it.each(characters)(
  "provides two bounded recordings and two complete prompts for %s",
  async (person) => {
    const clips = [];
    for (const lang of ["en", "fr"] as const) {
      const path = "/rehearsal/" + person + "-" + lang + ".mp3";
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
      const bytes = await loadRehearsalClip(signal, person, lang);
      expect(request).toHaveBeenCalledExactlyOnceWith(path, {
        signal,
        mode: "same-origin",
        credentials: "omit",
        redirect: "error",
      });
      expect(bytes.type).toBe("audio/mpeg");
      expect(bytes.size).toBe(clip.length);
      const prompt = (lang === "fr" ? fr : en).rehearsal3d.stories[person];
      expect(
        Object.values(prompt).every((text) => text.trim().length > 20),
      ).toBe(true);
      const marks = recordedPhrases[person][lang];
      const phrases = phraseTiming(
        prompt.line,
        lang,
        marks[marks.length - 1],
        marks,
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
