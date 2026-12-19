import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import {
  characters,
  characterName,
  savedCharacter,
  rememberCharacter,
} from "./cast";
import { asSceneUrl, characterPhoto } from "./assets";
import { environments } from "./locations";

afterEach(() => vi.unstubAllGlobals());

it("saves only the selected appearance locally and tolerates blocked or stale storage", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: storage.get.bind(storage),
    setItem: storage.set.bind(storage),
  });
  expect(savedCharacter()).toBe("violet");
  for (const id of characters) {
    rememberCharacter(id);
    expect(savedCharacter()).toBe(id);
  }
  expect(storage.size).toBe(1);
  storage.forEach((_, key) => storage.set(key, "legacy"));
  expect(savedCharacter()).toBe("violet");
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
  });
  expect(savedCharacter()).toBe("violet");
  expect(() => rememberCharacter("elise")).not.toThrow();
});

it("ships distinct, bounded stills and thumbnails for the whole cast", () => {
  const images = new Set<string>();
  const check = (href: string, limit: number) => {
    const bytes = readFileSync(
      new URL("../../../public" + href, import.meta.url),
    );
    expect(bytes.toString("ascii", 8, 12)).toBe("WEBP");
    expect(bytes.byteLength).toBeLessThanOrEqual(limit);
    images.add(bytes.toString("base64", 0, 1024));
  };
  expect(new Set(Object.values(characterName)).size).toBe(characters.length);
  for (const id of characters) {
    check(characterPhoto(id), 12 * 1024);
    for (const room of environments)
      check(asSceneUrl(room, "still", id), 384 * 1024);
  }
  expect(images.size).toBe(characters.length * (1 + environments.length));
});
