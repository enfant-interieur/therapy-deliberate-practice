# Quoti Therapy

Quoti Therapy helps psychotherapy trainees practise specific communication skills, record or type a response, and review structured feedback. The repository also contains an optional desktop Local Runtime Suite for running speech and language models on the learner's computer.

This is the existing Therapy Deliberate Practice application. Its repository, deployment identifiers, domain and account system stay the same. See the [Quoti Therapy guide](docs/quoti-therapy.md) for the ten practice improvements, artwork sources, data boundaries, migration and local release checks.

## Starting and resuming practice

Choose **Try 3D practice** from the library for a short rehearsal without an account. Select a fictional patient, listen to their story in English or French and try a response aloud or in writing. You can hide the prompt, reveal an example and compare two versions of your response. Choose **Follow-up** for the next part of the story. It is scripted in advance and has its own response space. Written drafts clear when you leave the rehearsal. This activity uses no microphone, grading service or credits.

Choose **Today’s exercise** for a daily prompt, follow an ordered **Practice path** or browse the library. In **My practice**, save exercises, arrange a queue, set a weekly response goal and see when to practise again. **History** lets you compare two attempts or retry one prompt with a specific criterion in mind. **Profile** includes optional Quoti portraits and interactive progress charts.

Choose an exercise from the library or try its suggestion in your interface language. When you start from an exercise, its name stays visible through account creation and setup. The confirmation link carries the public exercise path so you can open it in another browser and sign in there. Private session information stays out of that link. You can also create an account first and choose an exercise after signing in.

The connection dialog explains the available options for transcription and feedback. You can browse and draft a response before connecting. On smaller screens the prompt and response come before the reference material. Use the shortcuts to move between the prompt, criteria and your response.

**Check sound** plays a short tone or measures microphone input on your device for four seconds. It only requests microphone access when you select **Test microphone**. The check saves and sends no audio. **Type instead** goes directly to the written response.

The library offers a shortcut to your most recent unfinished exercise. The practice page honours a valid position saved in this browser. With no local position, it uses completed prompt identities to select the first unfinished prompt, including when you practised out of order.

The same [rehearsal is available as a single offline HTML file](scripts/avatar/README.md#standalone-rehearsal). The file includes all 24 recordings and the six settings. Open it locally to practise without a connection.

## What is in this repository

```text
apps/
  web/                    React learner and administration interface
  api/                    Shared Hono API, provider, and persistence code
  worker/                 Cloudflare Worker, D1 migrations, and R2 integration
packages/
  shared/                 Shared application types and utilities
services/
  local-runtime-suite/    FastAPI gateway, model adapters, and Tauri desktop app
infra/                    Local development resources
```

The production web path uses a Cloudflare Worker with D1 and R2. The desktop app starts a loopback-only FastAPI gateway. When local AI is selected, the browser calls that gateway directly; a hosted Worker cannot reach a learner's `127.0.0.1`.

## Requirements

- Node.js 24 LTS
- npm 11
- Python 3.12 and `uv` for Local Runtime development
- Rust stable and the Tauri platform prerequisites for desktop development
- Wrangler for Cloudflare Worker development
- Application-owned Better Auth authentication; provider credentials and a verified email sender for those login methods
- A Cloudflare account for production D1, R2, and Worker resources

The root `package.json` pins the supported Node.js and npm ranges.

## First local setup

Install the JavaScript dependencies:

```bash
npm ci
```

Copy the environment example:

```bash
cp .env.example .env
```

Set the values required by the surface you are running. Keep all secret values out of source control.

The browser requires no authentication environment variables. Configure the server-owned login as described in [the clean-start authentication guide](docs/auth/clean-start.md). Keep protected values in the secure runtime environment.

## Run the web application

For the Worker-backed application:

```bash
npm run dev
```

This starts the Worker development server and the Vite web server. You can also start them separately:

```bash
npm run dev:worker
npm run dev:web
```

The Node and SQLite API adapter remains available for focused local development:

```bash
npm run dev:api
```

## Use local models

The supported learner flow uses one local gateway for speech recognition and language evaluation.

1. Start the Local Runtime Suite from its desktop application or run the development gateway:

   ```bash
   npm run dev:local
   ```

2. Open the desktop application and wait until the gateway is ready.
3. Copy the local URL and pairing key shown by the desktop application.
4. Open Settings in the Therapy web application.
5. Select local AI, paste both values, and test the connection.
6. Load compatible speech and language models before starting practice.

The pairing key is stored in the browser for that exact loopback origin. The browser sends it only to the local gateway as a bearer credential. It is not sent to the hosted API, included in a URL, or written to ordinary application logs.

The default gateway origin is `http://127.0.0.1:8484`. Protected gateway routes require the pairing key. The public health route reveals only basic product status.

See [services/local-runtime-suite/README.md](services/local-runtime-suite/README.md) for model support, gateway development, and packaging details.

## Local-model support

The generated catalog in `apps/web/public/local-suite/models.json` is the source shown by the web and desktop interfaces.

| Model                                  | Purpose             | Packaged platforms                                       |
| -------------------------------------- | ------------------- | -------------------------------------------------------- |
| Qwen3 4B Instruct MLX                  | Language evaluation | Apple-silicon macOS                                      |
| Qwen3 4B Instruct through Transformers | Language evaluation | Apple-silicon macOS, Windows x64, Linux x64              |
| Parakeet MLX                           | Speech recognition  | Apple-silicon macOS                                      |
| Faster Whisper                         | Speech recognition  | Apple-silicon macOS, Intel macOS, Windows x64, Linux x64 |

Intel macOS does not advertise a packaged language model because PyTorch 2.13 has no Python 3.12 Intel-macOS wheel. The desktop interface filters the catalog by the detected platform instead of offering a model that cannot load.

## Configure authentication

The application uses Better Auth with D1 in Workers and SQLite in development. New accounts register directly with the application. The clean-start database retains the exercise catalogue and starts with no imported users, passwords, sessions, settings, or practice history. Supabase is not part of the new login flow. Google, GitHub, and Apple are available only when their application credentials are configured; confirmation and password recovery require a validated email sender. See [the clean-start guide](docs/auth/clean-start.md) for configuration and release checks. Former databases, storage, queues, and Worker versions remain separate rollback resources.

## Configure text-to-speech and R2

Real Time Mode generates or reuses patient audio and stores it in R2.
The [3D practice view](scripts/avatar/README.md) offers six seated patients,
six settings and four manual camera angles. For recordings with clear pauses,
**Cinema** can move closer during the story. Changing the character keeps the
assigned voice, playback position and draft. Speech timing is computed
locally in the browser. The public rehearsal and offline preview share their own short synthetic examples.

The Worker uses the `deliberate_practice_audio` R2 binding declared in `apps/worker/wrangler.jsonc`. Set `R2_BUCKET` to the bound bucket name. The Worker does not need S3-compatible R2 access keys.

The Node adapter uses the S3-compatible variables in `.env`:

```dotenv
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=deliberate-practice-audio
R2_PUBLIC_BASE_URL=
R2_S3_ENDPOINT=
```

Set `OPENAI_API_KEY` when hosted text-to-speech or hosted evaluation is required. The Worker value must be a Wrangler secret.

## Configure background queues

Administrator batch parsing and patient-audio generation use Cloudflare Queues so long-running work does not block the Worker request. Create the production queues once:

```bash
npx wrangler queues create admin-batch-parse
npx wrangler queues create patient-audio
```

The `ADMIN_BATCH_PARSE_QUEUE` and `PATIENT_AUDIO_QUEUE` producer and consumer bindings are declared in `apps/worker/wrangler.jsonc`. Keep those names aligned with the queues in the intended Cloudflare account. Queue creation and remote binding changes are production mutations and require explicit deployment authorization.

## Database migrations

Cloudflare tracks D1 migrations in `apps/worker/migrations`.

Apply local D1 migrations:

```bash
npm run migrate:local -w apps/worker
```

Apply remote D1 migrations only when you are deliberately changing the configured production database:

```bash
npm run migrate:remote -w apps/worker
```

Initialize the local SQLite database from the same schema:

```bash
sqlite3 apps/api/infra/local.db < apps/worker/migrations/0001_init_v2.sql
sqlite3 apps/api/infra/local.db < apps/api/infra/seed.sql
```

Apply the text-to-speech asset migration when the local database does not yet contain it:

```bash
sqlite3 apps/api/infra/local.db < apps/worker/migrations/0002_add_tts_assets.sql
```

## Administration

Local administration can use the development bypass only when `ENV=development`:

```dotenv
ENV=development
BYPASS_ADMIN_AUTH=true
DEV_ADMIN_TOKEN=choose-a-local-token
```

Store the token in browser local storage for local testing:

```js
localStorage.setItem("devAdminToken", "<DEV_ADMIN_TOKEN>");
```

Production administration uses Cloudflare Access plus `ADMIN_EMAILS`, `ADMIN_GROUPS`, `CF_ACCESS_AUD`, and the exact Access team origin in `CF_ACCESS_ISSUER` (for example, `https://your-team.cloudflareaccess.com`, without a trailing slash). Keep the development bypass disabled in production. The API fails closed when the audience or issuer is missing or invalid.

Authorized administrators can curate authors, criteria, patient examples, interaction examples, translations, publication state, and bulk selections. Batch parsing and patient-audio generation expose queued progress instead of holding the request open.

## Validate a change

Run the bounded repository checks:

```bash
npm run lint
npm test
npm run build
npm run audit:production
```

The continuous-integration workflow also checks Python formatting and tests, the generated model catalog, Rust formatting and tests, workflow syntax, and desktop release metadata.

Desktop package builds are manual and build-only. They do not create or update a GitHub Release. See [services/local-runtime-suite/desktop/README.md](services/local-runtime-suite/desktop/README.md) for the release boundary.

## Deployment boundary

Building and testing this repository does not deploy the Worker or publish a desktop release.

The Worker deployment command is:

```bash
npm run deploy:prod
```

Run it only with explicit deployment authorization and the intended Cloudflare account selected.

Desktop publication uses a separate manual workflow that validates the selected version tag and matching native build, signatures, notarization, and an explicit `PUBLISH` confirmation before it can create a draft release. GitHub environment protection is a repository setting, not something workflow YAML can establish. Treat publication as disabled until administrators independently verify required reviewers, no-bypass rules, version-tag restrictions, and environment-scoped credentials for both desktop release environments. Even after that setup, a human must inspect and publish any draft separately.

## Environment reference

Common server-side variables are:

- `OPENAI_API_KEY`
- `OPENAI_KEY_ENCRYPTION_SECRET`
- `AUTH_SECRET`
- `AUTH_BASE_URL`
- `AUTH_TRUSTED_ORIGINS`
- `AUTH_EMAIL_FROM`
- `AUTH_EMAIL_ENABLED`
- Provider credentials listed in [the authentication guide](docs/auth/migration.md)
- `R2_BUCKET`
- `R2_PUBLIC_BASE_URL`
- `ADMIN_EMAILS`
- `ADMIN_GROUPS`
- `CF_ACCESS_AUD`
- `CF_ACCESS_ISSUER`
- `ENV`
- `BYPASS_ADMIN_AUTH`
- `DEV_ADMIN_TOKEN`

`AI_MODE`, `LOCAL_STT_URL`, `LOCAL_LLM_URL`, and `LOCAL_LLM_MODEL` remain for the Node adapter and compatibility tests. The production learner flow does not expect a hosted Worker to call those loopback URLs. Users configure the browser-to-gateway connection in Therapy Settings.
