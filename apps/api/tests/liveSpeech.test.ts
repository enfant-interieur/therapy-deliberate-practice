import assert from "node:assert/strict";
import test from "node:test";
import { resolveEnv } from "../src/env";
import { synthesizeLiveSpeech } from "../src/providers/liveSpeech";
import { synthesizeWithOpenAI } from "../src/providers/openaiTts";
import {
  type SpeechSocketFactory,
  speechBounds,
  trimLivePcm,
  levelNarration,
} from "../src/providers/speechAudio";
import { patientSpeechProfile } from "../src/services/patientAudioService";
import { buildTtsCacheKey } from "../src/utils/ttsCache";

const script = "Je n’y arrive pas.";
const request = {
  apiKey: "synthetic-test-key",
  model: "gpt-live-1.2",
  voice: "sillage",
  text: script,
};

function frame(ms: number, level = 0) {
  const data = Buffer.alloc(ms * 48);
  if (level)
    for (let i = 0; i < data.length; i += 2)
      data.writeInt16LE((i % 4 === 0 ? 1 : -1) * level, i);
  return { type: "session.output_audio.delta", delta: data.toString("base64") };
}

function session(mode = "normal") {
  type Listener = (event: { data?: unknown }) => void;
  const handlers = new Map<string, Set<Listener>>();
  const sent: Record<string, any>[] = [];
  let closes = 0,
    played = false;
  const dispatch = (k: string, obj?: object) =>
    handlers.get(k)?.forEach((fn) => fn({ data: JSON.stringify(obj) }));
  const emit = (obj: object) => dispatch("message", obj);
  const socket = {
    addEventListener(k: string, fn: Listener) {
      if (!handlers.has(k)) handlers.set(k, new Set());
      handlers.get(k)!.add(fn);
    },
    removeEventListener(k: string, fn: Listener) {
      handlers.get(k)?.delete(fn);
    },
    close() {
      closes++;
    },
    accept() {},
    send(packet: string) {
      const e = JSON.parse(packet);
      sent.push(e);
      queueMicrotask(() => {
        if (mode === "timeout") return;
        if (e.type === "session.start") {
          if (mode === "provider error")
            return emit({
              type: "error",
              error: { message: "sensitive details" },
            });
          emit({
            type: "session.started",
            session: {
              model: request.model,
              audio: {
                output: {
                  voice: mode === "voice mismatch" ? "gleam" : request.voice,
                },
              },
            },
          });
        } else if (e.type === "session.input_audio.append" && !played) {
          played = true;
          if (mode === "no speech") {
            emit(frame(3600));
            emit(frame(4500));
            return;
          }
          emit(frame(640));
          emit(frame(850, 1200));
          emit({ type: "session.output_transcript.delta", delta: "Je n'y " });
          emit({
            type: "session.output_transcript.delta",
            delta: mode === "rewritten" ? "arriverai pas" : "arrive pas.",
          });
          emit(frame(820));
          if (mode === "rewritten") emit(frame(2400));
        } else if (e.type === "session.close") {
          if (mode === "lost") return dispatch("close");
          if (mode === "extra words")
            emit({
              type: "session.output_transcript.delta",
              delta: " Bonjour.",
            });
          emit({ type: "session.closed" });
        }
      });
    },
  };
  return {
    factory: (async () => socket) as SpeechSocketFactory,
    sent,
    closed: () => closes,
    listeners: () => [...handlers.values()].reduce((n, h) => n + h.size, 0),
  };
}

test("Live narration uses one private server connection with a silent clock and exact patient wording", async () => {
  const fixture = session();
  const result = await synthesizeLiveSpeech(request, fixture.factory);
  const start = fixture.sent[0];
  assert.equal(start.type, "session.start");
  assert.equal(start.session.model, request.model);
  assert.equal(start.session.audio.output.voice, "sillage");
  assert.equal(start.session.store, false);
  assert.equal(start.session.input.length, 1);
  assert.equal(start.session.input[0].role, "developer");
  assert.match(start.session.instructions, /français de France/);
  assert.ok(start.session.input[0].content[0].text.endsWith(script));
  assert(!JSON.stringify(fixture.sent).includes(request.apiKey));
  const silence = Buffer.from(fixture.sent[1].audio, "base64");
  assert(silence.equals(Buffer.alloc(1920)));
  assert.equal(fixture.sent.at(-1)?.type, "session.close");
  const data = Buffer.from(result.bytes);
  assert.equal(result.contentType, "audio/wav");
  assert.equal(data.readUInt32LE(24), 24000);
  assert.equal(data.readUInt16LE(22), 1);
  assert.equal(data.length, 44 + (140 + 850 + 230) * 48);
  assert.equal(speechBounds(data.subarray(44)).start, 140 * 48);
  assert.equal(fixture.closed(), 1);
  assert.equal(fixture.listeners(), 0);
});

for (const [mode, code] of [
  ["provider error", "live_provider_error"],
  ["lost", "live_response_incomplete"],
  ["voice mismatch", "live_session_mismatch"],
  ["rewritten", "speech_text_mismatch"],
  ["extra words", "speech_text_mismatch"],
  ["timeout", "live_speech_timeout"],
  ["no speech", "live_no_speech"],
])
  test("rejects and releases a Live recording on " + mode, async () => {
    const f = session(mode);
    await assert.rejects(
      synthesizeLiveSpeech(request, f.factory, mode === "timeout" ? 15 : 3000),
      (error: Error) => {
        assert.equal(error.message, code);
        return true;
      },
    );
    assert.equal(f.closed(), 1);
    assert.equal(f.listeners(), 0);
    assert.equal(f.sent.filter((e) => e.type === "session.start").length, 1);
    assert.equal(
      f.sent.filter((e) => e.type === "session.instructions.append").length,
      mode === "no speech" ? 1 : 0,
    );
  });

test("invalid formats and out-of-bounds scripts fail before dialing", async () => {
  const f = session();
  for (const text of ["", "...", "a".repeat(6001)])
    await assert.rejects(
      synthesizeLiveSpeech({ ...request, text }, f.factory),
      /out_of_bounds/,
    );
  assert.equal(f.sent.length, 0);
  await assert.rejects(
    synthesizeWithOpenAI({ ...request, format: "mp3" }),
    /requires_wav/,
  );
  assert.throws(() => trimLivePcm(Buffer.alloc(48000)), /invalid_speech_audio/);
  assert.throws(() => trimLivePcm(Buffer.alloc(47)), /invalid_speech_audio/);
  const pcm = Buffer.from(frame(450, 32760).delta, "base64");
  levelNarration(pcm);
  assert(Math.abs(pcm.readInt16LE(0)) < 27000);
  assert.equal(pcm.readInt16LE(0), -pcm.readInt16LE(2));
});

test("published language selects a natural voice and its own cache, with legacy overrides retained", async () => {
  const env = resolveEnv({});
  for (const tag of ["fr", "fr-CH", "FR_fr"])
    assert.equal(patientSpeechProfile(env, tag).voice, "sillage");
  for (const tag of ["en", "en-US", "en-GB"])
    assert.equal(patientSpeechProfile(env, tag).voice, "gleam");
  assert.equal(
    patientSpeechProfile({ ...env, openaiTtsVoice: "brise" }, "fr").voice,
    "brise",
  );
  assert.equal(
    patientSpeechProfile({ ...env, openaiTtsVoice: "marin" }, "en").voice,
    "gleam",
  );
  const previous = resolveEnv({ OPENAI_TTS_MODEL: "gpt-realtime-2.1-mini" });
  assert.equal(patientSpeechProfile(previous, "fr").voice, "marin");
  const keys = await Promise.all(
    [
      patientSpeechProfile(env, "en"),
      patientSpeechProfile(env, "fr"),
      patientSpeechProfile(previous, "fr"),
    ].map((p) => buildTtsCacheKey({ text: "OK", ...p })),
  );
  assert.equal(new Set(keys.map((k) => k.cacheKey)).size, 3);
});
