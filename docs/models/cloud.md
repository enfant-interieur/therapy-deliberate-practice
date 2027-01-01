# Cloud model roles

The backend selects models by workload. Learner credentials stay on the server;
request and result metadata identify the actual model used.

| Work                                                                     | Model            | Policy                                                                         |
| ------------------------------------------------------------------------ | ---------------- | ------------------------------------------------------------------------------ |
| Ratings, rubrics, original content and clinically meaningful translation | `gpt-6.2-sol`    | Extra-high reasoning; no silent evaluator downgrade                            |
| Ordinary translation and bounded extraction                              | `gpt-6-luna`     | No reasoning; ambiguous clinical content escalates to Sol                      |
| Recorded speech                                                          | `gpt-transcribe` | File transcription with JSON output and optional language/context hints        |
| Generated patient voice                                                  | `gpt-live-1.2`   | Backend Live session, language-specific voices, 24 kHz mono PCM wrapped in WAV |

GPT-6 Luna is the available routine model in the official catalogue. GPT-6.2
Sol requires a supported reasoning level. Routine translation keeps Luna's
existing no-reasoning policy. [OpenAI model catalogue](https://developers.openai.com/api/docs/models)

The [OpenAI Live voice catalogue](https://developers.openai.com/api/docs/guides/live-conversations#voice-options)
lists native French and English voices. The published example language selects
Sillage for French and Gleam for English in practice. The six demo patients
use distinct English voices plus Brise and Sillage in French. Each recording
is prepared once and served from the same site. Playback sends no provider request.

A backend [Live WebSocket](https://developers.openai.com/api/docs/guides/voice-websockets?api=live)
receives only the script and silent input frames. It has a 6,000-character
input bound, a 45-second deadline and a 6 MiB cap on decoded speech. Silence
at the start can trigger one reminder in the same session. The renderer waits
for a quiet tail and confirmation that the session closed. It rejects silent,
incomplete or reworded lines. The source language determines the voice before
single, batch and queue requests compute their cache keys. Explicit legacy
model overrides retain their own adapters. Realtime and Live requests use
WAV output and never go to the Speech endpoint. The UI identifies the voice
as generated. Lip movement is estimated from the recording.

## Configure inference

New learners see two choices after sign-in. Studio AI uses the Studio’s
hosted connection. Where prepaid payments are enabled, it opens the Practice
Credits wallet. Custom setup opens the OpenAI API key form and also offers
Local Runtime Suite. The server encrypts saved keys and returns availability
metadata. It checks models when connecting a key. Billing and endpoint
permissions affect which requests a project can complete. Local pairing keeps
transcription and evaluation on the learner’s computer. Optional generated
patient narration uses hosted speech.

## Link provider accounts

OpenAI’s website sign-in guide grants verified identity. Hosted registration
is currently limited to selected partners. ChatGPT plan usage requires
separate approval and has a Responses API contract. The published preview
excludes audio input and transcription. The supported inference route does
not cover the Studio’s speech generation endpoint. A single linked ChatGPT
account therefore cannot run the documented full Studio workflow.
[OpenAI website sign-in](https://developers.openai.com/siwc/website) ·
[Partner registration](https://developers.openai.com/siwc/request-client-id) ·
[Plan-usage preview](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)

Eligible ChatGPT Pro and Business subscribers can claim developer API
credits for an API organization they own. Use a project key from that
organization. This route uses developer API billing and covers eligible
Responses and voice usage under the project’s permissions.
[OpenAI API credits](https://developers.openai.com/api/docs/guides/chatgpt-api-credits)

Claude Platform supports structured text feedback. Its Linked Billing beta
covers Messages requests billed to an eligible Claude Platform organization.
Claude’s documented model API does not supply the Studio’s transcription or
speech synthesis. A Claude connection would need a separate speech provider.
[Claude model capabilities](https://platform.claude.com/docs/en/models/overview) ·
[Claude Linked Billing](https://platform.claude.com/docs/en/manage-claude/oauth-apps/linked-billing)

Mistral documents schema-based text output and Voxtral transcription and
speech generation via developer API keys. Before offering a Mistral connection,
the Studio would need an adapter for each capability and verified evaluation,
transcription, and patient voice in English and French under one project key.
[Structured output](https://docs.mistral.ai/inference/conversations/structured-output) ·
[Voxtral audio](https://docs.mistral.ai/studio/audio) ·
[Mistral API keys](https://docs.mistral.ai/admin/identity-access/api-keys)
