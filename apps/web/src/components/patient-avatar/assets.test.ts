import { afterEach, expect, it, vi } from "vitest";
import { loadPatientModel } from "./assets";
import { asSceneUrl, environments } from "./environments";

afterEach(() => vi.unstubAllGlobals());

const limit = 2 * 1024 * 1024;
const reply = (chunks: Uint8Array[], size?: number) => {
  const cancel = vi.fn();
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const chunk = chunks.shift();
        if (chunk) controller.enqueue(chunk);
        else controller.close();
      },
      cancel,
    },
    { highWaterMark: 0 },
  );
  const headers = new Headers();
  if (size !== undefined) headers.set("Content-Length", String(size));
  const get = vi.fn().mockResolvedValue(new Response(stream, { headers }));
  vi.stubGlobal("fetch", get);
  return { cancel, get, stream };
};

it("reads one same-origin model with cancellation and no redirects", async () => {
  const { get, stream } = reply([new Uint8Array([1]), new Uint8Array([2, 3])]);
  const { signal } = new AbortController();
  expect(new Uint8Array(await loadPatientModel(signal))).toEqual(
    new Uint8Array([1, 2, 3]),
  );
  expect(get).toHaveBeenCalledExactlyOnceWith("/avatars/patient-violet.glb", {
    mode: "same-origin",
    redirect: "error",
    signal,
  });
  expect(stream.locked).toBe(false);
});

it.each([undefined, 1, limit])(
  "cancels oversized streamed data with declared length %s",
  async (size) => {
    const { cancel, stream } = reply(
      [new Uint8Array(limit), new Uint8Array(1)],
      size,
    );
    await expect(
      loadPatientModel(new AbortController().signal),
    ).rejects.toThrow("avatar_asset_too_large");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(stream.locked).toBe(false);
  },
);

it("rejects an oversized declared length before reading or parsing the bytes", async () => {
  const { cancel } = reply([new Uint8Array(1)], limit + 1);
  await expect(loadPatientModel(new AbortController().signal)).rejects.toThrow(
    "avatar_asset_unavailable",
  );
  expect(cancel).toHaveBeenCalledTimes(1);
});

it("rejects empty actor data", async () => {
  reply([]);
  await expect(loadPatientModel(new AbortController().signal)).rejects.toThrow(
    "avatar_asset_invalid",
  );
});

it("shares the cedar scene but uses a distinct guide and still in the shaman setting", () => {
  for (const part of ["room", "seat"] as const)
    expect(asSceneUrl("grove", part)).toBe(asSceneUrl("ritual", part));
  for (const part of ["still", "guide", "small"] as const)
    expect(asSceneUrl("grove", part)).not.toBe(asSceneUrl("ritual", part));
  const listeners = new Set(environments.map((id) => asSceneUrl(id, "guide")));
  expect(listeners).toEqual(
    new Set([
      "/avatars/scenes/therapist.webp",
      "/avatars/scenes/ritual-guide.webp",
    ]),
  );
});

it("does not fetch an invalid character or an already cancelled selection", async () => {
  const { get } = reply([new Uint8Array([1])]);
  const controller = new AbortController();
  await expect(
    loadPatientModel(controller.signal, "../../invalid" as never),
  ).rejects.toThrow("avatar_unknown_character");
  controller.abort();
  await expect(
    loadPatientModel(controller.signal, "kenji"),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(get).not.toHaveBeenCalled();
});
