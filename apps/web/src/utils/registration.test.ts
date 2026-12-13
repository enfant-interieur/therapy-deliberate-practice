import { expect, it } from "vitest";
import type { Task } from "@deliberate/shared";
import en from "../locales/en/registration.json";
import fr from "../locales/fr/registration.json";
import {
  registrationChoices,
  registrationLanguage,
  registrationResendLanguage,
} from "./registration";

it("allows only a single language hint on the public verification callback", () => {
  const read = (href: string) =>
    registrationLanguage(new URL(href, "https://studio.test"));
  const callback = "/login?verified=1&lang=fr&returnTo=";
  expect(read(callback + "%2Fpractice%2Freflect-2")).toBe("fr");
  expect(read("/login?returnTo=%2F&verified=1&lang=en")).toBe("en");
  for (const bad of [
    "",
    "//example.org",
    "/history",
    "/practice/..",
    "/practice/x/",
    "/practice/a%2Fb",
    "/practice/x?session=demo",
    "/practice/x#draft",
  ]) {
    expect(read(callback + encodeURIComponent(bad))).toBeUndefined();
  }
  for (const bad of [
    "/login?lang=fr",
    "/signup?verified=1&lang=fr&returnTo=/",
    "/forgot-password?verified=1&lang=fr&returnTo=/",
    "/login?verified=1&lang=de&returnTo=/",
    "/login?verified=0&lang=fr&returnTo=/",
    callback + "/&lang=en",
    callback + "/&verified=1",
    callback + "/&extra=y",
    callback + "/#suffix",
  ]) {
    expect(read(bad)).toBeUndefined();
  }
});

it("only carries a local resend language through a plain public sign-in link", () => {
  const read = (path: string, language: unknown) =>
    registrationResendLanguage(new URL(path, "https://studio.test"), language);
  expect(read("/login", "fr")).toBe("fr");
  expect(read("/login?returnTo=%2Fpractice%2Fabc", "en")).toBe("en");
  for (const hint of [undefined, "de", {}, ["en"]])
    expect(read("/login", hint)).toBeUndefined();
  for (const path of [
    "/signup",
    "/login#changed",
    "/login?returnTo=/history",
    "/login?returnTo=//elsewhere",
    "/login?returnTo=/practice/abc%3Fprivate",
    "/login?returnTo=/&returnTo=/",
    "/login?returnTo=/&verified=1",
    "/login?authError=denied",
  ])
    expect(read(path, "fr")).toBeUndefined();
});

it("lists at most three unique public exercises, omitting unsafe IDs and unwanted fields", () => {
  const normal = {
    id: "ok",
    title: "A first exercise",
    base_difficulty: 3,
    is_published: true,
    language: "en",
    description: "Unneeded",
  } as Task;
  const options = registrationChoices(
    [
      { ...normal, id: "a?state=1" },
      { ...normal, id: "a#fragment" },
      { ...normal, id: "a/b" },
      { ...normal, id: "wrong", language: "fr" },
      { ...normal, id: "hidden", is_published: false },
      { ...normal, id: "blank", title: "   " },
      { ...normal, id: "bad", base_difficulty: 0 },
      { ...normal, id: "long", base_difficulty: 5 },
      normal,
      normal,
      { ...normal, id: "other" },
      { ...normal, id: "easy", base_difficulty: 1 },
    ],
    "en",
  );
  expect(options.map((i) => i.id)).toEqual(["easy", "ok", "other"]);
  expect(Object.keys(options[0]).sort()).toEqual([
    "base_difficulty",
    "id",
    "title",
  ]);
  expect(registrationChoices(undefined, "fr")).toEqual([]);
});

it("offers the same choices and level information in both languages", () => {
  expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
  for (const strings of [en, fr]) expect(strings.level).toContain("{{level}}");
});
