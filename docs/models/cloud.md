# Cloud model roles

The backend selects models by workload. Learner credentials stay on the server;
request and result metadata identify the actual model used.

| Work | Model | Policy |
| --- | --- | --- |
| Ratings, rubrics, original content and clinically meaningful translation | `gpt-6.2-sol` | Extra-high reasoning; no silent evaluator downgrade |
| Ordinary translation and bounded extraction | `gpt-6-luna` | No reasoning; ambiguous clinical content escalates to Sol |
| Recorded speech | `gpt-transcribe` | File transcription with JSON output and optional language/context hints |
| Generated patient voice | `gpt-realtime-2.1-mini` | Backend-only Realtime connection, Marin voice, 24 kHz mono PCM wrapped in WAV |

GPT-6 Luna is the available routine model in the official catalogue. GPT-6.2
Sol requires a supported reasoning level. Routine translation keeps Luna's
existing no-reasoning policy. [OpenAI model catalogue](https://developers.openai.com/api/docs/models)

Narration is bounded to 6,000 input characters, 45 seconds and 6 MiB of decoded
audio. The connection closes after one response or any failure. Incomplete audio
and a returned transcript that changes the patient wording are rejected before
caching. Existing explicitly selected Speech API models retain their adapter;
a Realtime model is never sent to `/audio/speech` and WAV data is never labelled
MP3. The UI identifies the voice as generated. This is prepared narration rather
than a live conversational agent or phoneme-aligned lip synchronization.

## Configure inference

When the Studio has a server-provided key, the new-account dialog can select
OpenAI with one action. A learner can instead verify and save a personal project
key. The server encrypts that key and returns only availability metadata. The
model check verifies the project can see the three practice models. Billing and
endpoint permissions also affect whether a request completes. Local Runtime
Suite lets learners pair the browser for local transcription and evaluation.
Optional generated patient narration uses hosted speech.

## Link provider accounts

Hosted Sign in with ChatGPT requires an OpenAI-registered client, exact HTTPS
callback and approval for ChatGPT plan usage. The documented open-source
authorization uses a loopback callback and grants eligible Responses requests.
Voice requires a separate OpenAI API credential or an explicitly selected
speech path. Enable website account linking after OpenAI has approved the
integration and both text and voice have passed end-to-end checks.
[OpenAI website registration](https://developers.openai.com/siwc/website) ·
[ChatGPT plan limits](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) ·
[Partner interest form](https://openai.com/form/sign-in-with-chatgpt-interest/)

Claude Linked Billing is available in beta for eligible Claude Platform
organizations. It requires a registered OAuth app, a verified identity provider
for backend assertions, an operator service account and its workspace.
A Studio rollout would need a Claude text adapter and a separate speech
provider. [Claude Linked Billing](https://platform.claude.com/docs/en/manage-claude/oauth-apps/linked-billing/set-up-your-app)

Mistral offers text inference, transcription and speech through its Studio API.
The published authentication instructions cover developer API keys and service
identity. A consumer Vibe sign-in path for these requests would need separate
provider support. [Mistral API keys](https://docs.mistral.ai/admin/identity-access/api-keys) ·
[Mistral voice](https://docs.mistral.ai/studio/audio)
