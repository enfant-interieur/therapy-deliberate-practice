import { getOpenAIClient } from "./openaiClient";
import { createProviderError } from "./providerErrors";
import {
  LIMIT_BYTES,
  TIMEOUT_MS,
  SPEECH_RATE,
  speechBounds,
  speechWords,
  trimLivePcm,
  levelNarration,
  pcmToWave,
  type Socket,
  type SpeechSocketFactory,
} from "./speechAudio";

const cadence = 40;
const bytesPerMs = (SPEECH_RATE * 2) / 1000;

// A Live session uses an input clock even when the patient speaks first.
// Only these zero samples go upstream. Never relay a learner's microphone.
const silence = JSON.stringify({
  type: "session.input_audio.append",
  audio: btoa("\0".repeat(bytesPerMs * cadence)),
});

const connect: SpeechSocketFactory = async (apiKey, _model, signal) => {
  const client = getOpenAIClient({ apiKey });
  const endpoint = new URL(
    "live/sessions",
    client.baseURL.replace(/\/?$/, "/"),
  );
  if (
    endpoint.origin !== "https://api.openai.com" ||
    endpoint.username ||
    endpoint.password
  )
    throw createProviderError("live_connection_failed");
  const headers = {
    Authorization: "Bearer " + apiKey,
    "OpenAI-Safety-Identifier": "quotitherapy-patient-narration",
  };
  if ("WebSocketPair" in globalThis) {
    const response = await fetch(endpoint, {
      headers: { ...headers, Upgrade: "websocket" },
      signal,
      // Workers support manual redirects. Reject anything except the 101 below.
      redirect: "manual",
    });
    const socket = (response as Response & { webSocket?: Socket }).webSocket;
    if (response.status !== 101 || !socket) {
      await response.body?.cancel();
      throw createProviderError("live_connection_failed");
    }
    return socket;
  }
  // The standard Node WebSocket cannot set an Authorization header.
  const { WebSocket } = await import("ws");
  signal.throwIfAborted();
  const socket = new WebSocket(endpoint.toString().replace(/^https:/, "wss:"), {
    headers,
    handshakeTimeout: 12000,
    followRedirects: false,
    maxPayload: 512_000,
  });
  // An aborted handshake may emit after the request's own listeners detach.
  socket.on("error", () => {});
  return socket as unknown as Socket;
};

type LiveNarration = {
  apiKey: string;
  model: string;
  voice: string;
  text: string;
  instructions?: string;
};

function opening(input: LiveNarration) {
  const french = input.voice === "brise" || input.voice === "sillage";
  const direction = french
    ? "Parle uniquement en français de France, avec une prononciation francophone naturelle et des liaisons fluides. Tu parles à une seule personne en consultation, à voix posée. Des pauses brèves entre les phrases, une émotion sincère et discrète. Pas de ton de lecture, pas de voix de publicité."
    : "Speak only in your natural native English accent. Quiet, candid one-to-one disclosure, with small natural pauses between sentences. Keep it human, understated, and conversational. No announcer voice.";
  const cue = french
    ? "Dis tout de suite et une seule fois le texte suivant, mot pour mot, sans ajouter de salutation ni de commentaire. Arrête-toi ensuite et écoute en silence. Texte à dire : "
    : "Start the conversation now in English. Immediately say this exact line, word for word, then pause and listen. Your entire opening line is: ";
  const instructions = [
    direction,
    input.instructions,
    french
      ? "Tu incarnes le patient. C’est toi qui commences, tout de suite, en disant uniquement la réplique fournie. Ensuite, attends en silence."
      : "You are the patient. You speak first, immediately when connected. Use only the opening line supplied by the developer. Then wait silently.",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    type: "session.start",
    session: {
      model: input.model,
      store: false,
      instructions,
      input: [
        {
          type: "message",
          role: "developer",
          content: [{ type: "input_text", text: cue + input.text }],
        },
      ],
      audio: {
        format: { type: "audio/pcm", rate: SPEECH_RATE },
        output: { voice: input.voice },
      },
      delegation: { type: "client" },
    },
  };
}

// Live sends continuous PCM, including silence. Close after the complete
// script and a quiet tail, and require the server's final acknowledgement.
// This is a single bounded render. There is no automatic second paid call.
export async function synthesizeLiveSpeech(
  input: LiveNarration,
  factory: SpeechSocketFactory = connect,
  timeoutMs = TIMEOUT_MS,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  if (!input.text.trim() || input.text.length > 6000)
    throw createProviderError("speech_input_out_of_bounds");
  const expected = speechWords(input.text);
  if (!expected) throw createProviderError("speech_input_out_of_bounds");
  return new Promise((resolve, reject) => {
    let socket: Socket | undefined,
      state: "opening" | "starting" | "reading" | "closing" | "done" =
        "opening";
    let clock: ReturnType<typeof setInterval> | undefined;
    let transcript = "",
      total = 0,
      lastVoice = 0,
      lastCaption = 0;
    const chunks: Uint8Array[] = [];
    const greeting = opening(input);
    let reminded = false;
    const controller = new AbortController();
    const deadline = setTimeout(
      () => fail("live_speech_timeout"),
      Math.min(timeoutMs, TIMEOUT_MS),
    );
    function cleanup() {
      state = "done";
      clearTimeout(deadline);
      clearInterval(clock);
      controller.abort();
      chunks.length = 0;
      if (!socket) return;
      socket.removeEventListener("open", start);
      socket.removeEventListener("message", read);
      socket.removeEventListener("close", closed);
      socket.removeEventListener("error", broken);
      try {
        socket.close(1000, "complete");
      } catch {
        /* Already closed. */
      }
    }
    function fail(code: string) {
      if (state === "done") return;
      cleanup();
      reject(createProviderError(code));
    }
    function broken() {
      fail("live_connection_failed");
    }
    function closed() {
      fail("live_response_incomplete");
    }
    function send(payload: string) {
      try {
        socket!.send(payload);
      } catch {
        broken();
      }
    }
    function start() {
      if (state !== "opening") return;
      state = "starting";
      send(JSON.stringify(greeting));
    }
    function finish() {
      clearInterval(clock);
      state = "closing";
      send(JSON.stringify({ type: "session.close" }));
    }
    function read({ data }: { data?: unknown }) {
      if (state === "done") return;
      try {
        if (typeof data !== "string" || data.length > 512_000)
          return fail("invalid_live_event");
        const e = JSON.parse(data);
        if (e.type === "error") return fail("live_provider_error");
        if (e.type === "session.started") {
          if (
            state !== "starting" ||
            e.session?.model !== input.model ||
            e.session?.audio?.output?.voice !== input.voice
          )
            return fail("live_session_mismatch");
          state = "reading";
          clock = setInterval(() => {
            if (state === "reading") send(silence);
          }, cadence);
          return;
        }
        if (e.type === "session.closed") {
          if (state !== "closing" || !lastVoice) return closed();
          if (speechWords(transcript) !== expected)
            return fail("speech_text_mismatch");
          const pcm = new Uint8Array(total);
          let at = 0;
          for (const chunk of chunks) {
            pcm.set(chunk, at);
            at += chunk.length;
          }
          const bytes = pcmToWave([levelNarration(trimLivePcm(pcm))]);
          cleanup();
          resolve({ bytes, contentType: "audio/wav" });
          return;
        }
        if (state !== "reading" && state !== "closing") return;
        if (e.type === "session.output_transcript.delta") {
          if (typeof e.delta !== "string") return fail("invalid_live_event");
          transcript += e.delta;
          lastCaption = total;
          if (transcript.length > 12000)
            return fail("speech_transcript_too_large");
        }
        if (e.type !== "session.output_audio.delta") return;
        if (typeof e.delta !== "string") return fail("invalid_speech_audio");
        const pcm = Uint8Array.from(atob(e.delta), (c) => c.charCodeAt(0));
        if (total + pcm.length > LIMIT_BYTES)
          return fail("speech_audio_too_large");
        const { end } = speechBounds(pcm);
        if (end >= 0) lastVoice = total + end;
        chunks.push(pcm);
        total += pcm.length;
        if (state !== "reading") return;
        if (!lastVoice) {
          // A session may wait for a caller even with a scripted opening.
          // Only prompt once, in the same connection, before any words arrive.
          if (!reminded && !transcript && total >= 3400 * bytesPerMs) {
            reminded = true;
            send(
              JSON.stringify({
                type: "session.instructions.append",
                event_id: "start_narration",
                delegation_id: null,
                content: greeting.session.input[0].content[0].text,
              }),
            );
          }
          if (total > 8000 * bytesPerMs) fail("live_no_speech");
          return;
        }
        const quiet = (total - lastVoice) / bytesPerMs;
        if (
          quiet >= 750 &&
          total - lastCaption >= 550 * bytesPerMs &&
          speechWords(transcript) === expected
        )
          finish();
        else if (quiet > 3000) fail("speech_text_mismatch");
      } catch {
        fail("invalid_live_event");
      }
    }
    void factory(input.apiKey, input.model, controller.signal)
      .then((s) => {
        if (state === "done") {
          s.close(1000, "complete");
          return;
        }
        socket = s;
        s.addEventListener("error", broken);
        s.addEventListener("close", closed);
        s.addEventListener("message", read);
        if (s.accept) {
          s.accept();
          start();
        } else s.addEventListener("open", start);
      })
      .catch(broken);
  });
}
