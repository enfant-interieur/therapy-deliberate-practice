// Run the real upgrade in workerd. A Node fetch stub accepts options that
// Cloudflare rejects before sending any request. All traffic terminates here.
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import {
  Miniflare,
  convertV4MiniflareOptions,
  Response,
  WebSocketPair,
} from "miniflare";

test("Worker narration upgrades once, sends silence, and refuses redirects", async (t) => {
  const { outputFiles } = await build({
    stdin: {
      contents: `
    import { synthesizeLiveSpeech } from "./apps/api/src/providers/liveSpeech";
    export default { async fetch(request) {
      const {voice, text} = await request.json();
      try {
        const result = await synthesizeLiveSpeech({
          model: "gpt-live-1.2", apiKey: "synthetic-test-only", voice, text
        }, undefined, 5000);
        return new Response(result.bytes, {headers:{"Content-Type":result.contentType}});
      } catch {
        return new Response(null, {status:502});
      }
    }};
  `,
      resolveDir: process.cwd(),
      loader: "ts",
    },
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    target: "es2022",
    conditions: ["workerd", "worker"],
  });
  let redirect = false;
  const visited = [],
    voices = [];
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      host: "127.0.0.1",
      port: 0,
      modules: true,
      script: outputFiles[0].text,
      compatibilityDate: "2026-10-01",
      compatibilityFlags: ["nodejs_compat"],
      outboundService: async (req) => {
        visited.push(req.url);
        if (redirect)
          return new Response(null, {
            status: 307,
            headers: { location: "https://redirect.invalid/" },
          });
        assert.equal(req.headers.get("upgrade")?.toLowerCase(), "websocket");
        assert.equal(
          req.headers.get("authorization"),
          "Bearer synthetic-test-only",
        );
        const [client, server] = Object.values(new WebSocketPair());
        const emit = (type, delta) =>
          server.send(JSON.stringify({ type, delta }));
        let voice,
          played = false;
        server.accept();
        server.addEventListener("message", ({ data }) => {
          const event = JSON.parse(data);
          if (event.type === "session.start") {
            voice = event.session.audio.output.voice;
            voices.push(voice);
            server.send(
              JSON.stringify({
                type: "session.started",
                session: event.session,
              }),
            );
          } else if (event.type === "session.input_audio.append" && !played) {
            played = true;
            assert.ok(Buffer.from(event.audio, "base64").every((v) => v === 0));
            const audio = Buffer.alloc(48000);
            for (let i = 0; i < audio.length; i += 2)
              audio.writeInt16LE(Math.round(1600 * Math.sin(i * 0.12)), i);
            emit("session.output_audio.delta", audio.toString("base64"));
            emit(
              "session.output_transcript.delta",
              voice === "sillage"
                ? "Je voudrais en parler."
                : "I want to talk.",
            );
            emit(
              "session.output_audio.delta",
              Buffer.alloc(48000).toString("base64"),
            );
          } else if (event.type === "session.close") emit("session.closed");
        });
        return new Response(null, { status: 101, webSocket: client });
      },
    }),
  );
  t.after(() => mf.dispose());
  const render = (voice, text) =>
    mf.dispatchFetch("https://test.invalid/", {
      method: "POST",
      body: JSON.stringify({ voice, text }),
    });
  for (const [voice, text] of [
    ["sillage", "Je voudrais en parler."],
    ["gleam", "I want to talk."],
  ]) {
    const response = await render(voice, text);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "audio/wav");
    const wave = Buffer.from(await response.arrayBuffer());
    assert.equal(wave.toString("ascii", 0, 4), "RIFF");
    assert.equal(wave.readUInt32LE(24), 24000);
  }
  redirect = true;
  assert.equal((await render("gleam", "I want to talk.")).status, 502);
  assert.deepEqual(voices, ["sillage", "gleam"]);
  assert.deepEqual(
    visited,
    Array(3).fill("https://api.openai.com/v1/live/sessions"),
  );
});
