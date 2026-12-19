import type { Page } from "@playwright/test";
import { fulfillJson } from "./fixtures.ts";

const task = {
  id: "voice-task",
  title: "Empathic reflection",
  description: "Reflect the concern.",
  language: "en",
  base_difficulty: 2,
  tags: [],
  criteria: [],
};
export const item = {
  session_item_id: "first",
  task_id: task.id,
  example_id: "prompt",
  target_difficulty: 2,
  patient_text: "I worry I am asking too much.",
};
export const clip = {
  statement_id: "prompt",
  cache_key: "voice",
  status: "ready",
  audio_url: "/api/v1/tts/voice",
};

export function testAudio() {
  const rate = 16000;
  const size = 20 * rate * 2;
  const wav = Buffer.alloc(size + 44);
  wav.write("RIFF");
  wav.writeUInt32LE(size + 36, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(size, 40);
  for (let i = 0; i < rate; i++)
    wav.writeInt16LE(Math.round(9000 * Math.sin(i / 12)), 44 + i * 2);
  return wav;
}

export async function installPractice(
  page: Page,
  voice?: { audio: Buffer; text: string },
) {
  const requests = { renderer: 0, preparation: 0, downloads: 0 };
  page.on("request", (request) => {
    if (/patientScene|\.glb(?:\?|$)/.test(request.url())) requests.renderer++;
    if (request.url().includes("/patient-audio/prefetch"))
      requests.preparation++;
  });
  await page.route("**/api/v1/tasks/voice-task*", (r) => fulfillJson(r, task));
  await page.route("**/api/v1/sessions?*", (r) =>
    fulfillJson(r, [
      {
        id: "demo",
        source_task_id: task.id,
        mode: "single_task",
        created_at: 1,
        ended_at: null,
        item_count: 1,
        completed_count: 0,
        items: [voice ? { ...item, patient_text: voice.text } : item],
      },
    ]),
  );
  await page.route("**/api/v1/sessions/demo/attempts", (r) =>
    fulfillJson(r, []),
  );
  await page.route("**/api/v1/practice/patient-audio/prefetch", (r) =>
    fulfillJson(r, clip),
  );
  await page.route("**/api/v1/practice/patient-audio/prefetch-batch", (r) =>
    fulfillJson(r, { items: [clip], ready_count: 1, total_count: 1 }),
  );
  await page.route("**/api/v1/tts/voice", (r) => {
    requests.downloads++;
    return r.fulfill({
      contentType: "audio/wav",
      body: voice?.audio ?? testAudio(),
    });
  });
  return requests;
}
