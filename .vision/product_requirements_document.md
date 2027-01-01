# Product requirements

## Purpose and scope

Quoti Therapy must support published-task discovery, spoken or typed attempts, structured evaluation, progress review, minigames, administration, and an optional on-device inference path. These requirements govern product behavior and evidence. They do not by themselves authorize deployment, release publication, tags, signing, notarization, Cloudflare mutations, or store submission.

## Learner practice and evaluation

Authenticated learners must be able to find and open published tasks, understand their criteria and examples, record or type a response, inspect the transcript, request evaluation, and review criterion-level feedback. Recording, upload, transcription, evaluation, and persistence are separate visible states. Retrying a failed later phase must not needlessly discard successful earlier work.

The optional 3D patient view must make no model or renderer requests before explicit opt-in. Each of six selectable same-origin, seated full-body characters is limited to 2 MiB and 68,000 triangles, including the articulated head. Load only the requested character. A change preserves playback, setting and framing. Keep the current character visible if a replacement fails. The default framing shows a supported seated pose and both feet. A seated view and a close-up make speech visible. A dialogue view adds a foreground listener and redirects the speaker’s gaze. The shaman setting shares the cedar grove and keeps its own listener. Every character must work in all six settings and four camera positions. A matching still of the seated scene remains available for reduced motion or graphics failure. Visible speech accompaniment is capped at 30 frames per second with no continuous drawing while idle or offscreen. Existing text, playback, recording and evaluation remain independently usable.

The public rehearsal at `/rehearsal` is an explicit opt-in from the library. It must load only the selected fictional story in the current language, disclose the synthetic voice and keep the text and response activity usable if the recording fails. Selecting another story, language or part must stop the previous voice. The follow-up is scripted and independent of the learner’s response. Written responses and comparison state must be separate for each character, language and part, stay in memory and clear on leaving or changing accounts. Rehearsals must never create a graded attempt, access a microphone or consume credits.

Phrase playback and synchronized captions must be optional and follow the native patient player. Hidden text stays hidden across playback and scene changes. The learner must retain regular playback if there is no reliable phrase timing. Estimated timings must be distinguished from supplied recording cues.

The scene picker must work with a keyboard, touch, reduced motion and without WebGL. Changing scenes must preserve the speaker, the learner’s draft and the current playback time and speed. Only the chosen full-size environment and any listener required by the shot load. An unsuccessful change must keep a usable scene with a retry. Learners can restore the original site colours separately. Site preferences contain only the setting identifier, the character identifier and a colour preference. Speech movement must follow the actual patient audio, including quiet intervals, seeks, pauses, rate changes and replays. No scene feature requires a new network service or a second player.

The server must validate user, task, example, session, publication, and ownership relationships before persistence. Cloud evaluation uses GPT-6.2 Sol with extra-high reasoning. Ordinary formatting and bounded extraction use GPT-6 Luna. Clinically meaningful translations require Sol. Recorded speech uses gpt-transcribe and generated patient narration uses gpt-live-1.2 through the Live API with language-specific voices, WAV output, finite time and size limits, exact transcript checking, an explicit generated-voice disclosure and no microphone or browser API key in that transport. Requests have explicit output budgets and timeouts, reject refused or incomplete output, and preserve recoverable work when a provider fails. Evaluator output must match the expected schema, and overall totals must be recomputed from accepted criterion values. Persisted attempts must record provider/model identity and either `cloud_trusted` or `local_unverified` provenance.

Personal history and adaptive practice may use visibly labeled local-unverified results. Public leaderboards, cross-user rankings, trusted comparative statistics, and claims about evaluator equivalence must exclude local-unverified and ambiguously classified legacy results.

## Authentication

Learner login is managed by Better Auth in the application backend with D1 in production and SQLite locally. Google, GitHub, Apple and verified email/password sign-in are supported when their delivery and provider credentials are configured. Registration, confirmation resend, complete password reset, persistent sessions, sign-out, password change and revocation of other sessions must have recoverable English/French interfaces. Authentication uses server-validated HttpOnly cookies, durable rate limiting and origin protection for cookie-authenticated mutations. OAuth access and refresh token storage is encrypted; implicit email-based account linking is disabled. Sensitive account changes require fresh verified authentication. Administrator authorization remains Cloudflare Access.

The clean-start release uses a fresh database, audio bucket and background queues. It copies only tasks, grading criteria, patient examples and interaction examples from the former application catalogue. It does not export or import Supabase accounts or copy previous users, credentials, sessions, settings, practice history or jobs. New users register through application-owned authentication. Former databases, buckets, queues and Worker versions remain separate rollback resources. Reverting after new registrations requires preserving and reconciling those new accounts and histories. Email registration and recovery require verified delivery; unavailable social providers are omitted from login and signup. Login, signup and password-recovery requests use separate routes with one primary submit action per form. Recovery and registration remain quiet text links, and verification resend is shown only after registration or an unverified-email error. A successful continuous-integration run must match the exact current main commit before automatic publication.

## Inference setup

Signup explains how learners choose a service for transcription and feedback after sign-in. When the account still needs inference setup, the first dialog offers one primary action. Learners can activate the existing Studio OpenAI connection, verify and save a personal OpenAI key, or pair their local runtime. Local-only learners who still need to pair on this browser see the pairing path first. The dialog can be dismissed for the authenticated browser session and reopened from Settings or Help. A configured account continues directly to the requested page.

The guided personal key flow checks OpenAI project access to the Studio's analysis, transcription and speech models before it stores the encrypted key and activates cloud mode together. Local pairing checks the gateway and keeps the pairing key on the browser. A mode change alone preserves the learner's saved gateway address. Website account login and inference authorization are independent. Inference account-link actions require a working provider registration and explicit coverage for the application's text and voice paths.

## Sessions, profiles, and administration

Practice and minigame sessions must restore partial progress safely, handle stale or corrupt state without trapping the learner, reject cross-user access, prevent duplicate completion, preserve recoverable drafts after failures, and delete only the selected owned session after confirmation.

Users must be able to update their own profile with validation and recoverable failure behavior. New profiles start private. Sharing is opt-in, respects existing choices and excludes private attempts, unverified local scores, account email addresses, saved exercises, goals, queues and minigame history. Public aggregates use only trusted evaluations on published exercises.

Learners can discover a daily exercise or a practice path in their language without signing in. Private study plans support bookmarks, an ordered queue, spaced review, a weekly goal and an optional Quoti portrait. Updates must preserve ownership and detect conflicting revisions. A portrait change must preserve unsaved profile edits. The learner can compare rubric feedback and retry one available prompt with a selected criterion. Numerical changes require a matching prompt, difficulty and evaluation provenance. These actions leave the existing consent and charging rules in place.

Authorized administrators must be able to create, parse, import, edit, translate, duplicate, reorder, publish, bulk-manage, and delete tasks, authors, criteria, patient examples, and interaction examples. Production queue-based parsing and patient-audio generation must remain non-blocking and observable. Source parsing must reject forbidden destinations and redirects, enforce bounded time and bytes, validate content type, and preserve editable work after failure. Non-administrators must be rejected by the server.

## Local Runtime Suite and models

The desktop application must start and stop exactly one owned gateway, distinguish it from a foreign listener, use one atomic durable configuration, and show truthful gateway, model, restart, storage, cache, and diagnostic states. The gateway must bind to loopback by default and enforce capability, Origin, and Host policies. Health must expose stable product identity without leaking the capability or therapy content.

The capability key must be masked by default, explicitly revealable and copyable, and atomically replaceable after confirmation. The browser stores it only for the normalized loopback origin and never sends it to the hosted API, query strings, logs, telemetry, or error reporting.

Every generated model-catalog entry must map to a real implementation with immutable default revision, accurate platform/backend support, endpoint, memory guidance, and approximate size. Model lifecycle operations must be synchronized per model. Gateway health and catalog access must not wait for model downloads. Prompts, transcripts, and outputs must remain absent from ordinary and diagnostic logs.

## Usability, accessibility, and language

The application supports English and French. Audited user-facing strings must come from locale resources, preserve state across language changes, and remain readable with long translations. Normal, loading or slow, empty, failure, recovery, keyboard/focus, 360-pixel mobile, 768-pixel intermediate, and 1100-pixel desktop behavior must have proportionate evidence across major routed and native surfaces.

Controls need accessible names, visible focus, touch-friendly targets, status that is not conveyed by colour alone, and reduced-motion behavior for animation-heavy states. Long operations require honest phase information and cancellation or safe retry only where the underlying operation supports it.

## Practice Credits

When enabled, Studio Credits are an account-owned hosted inference path. Verified learners can buy a USD pack through hosted Stripe Checkout and authorize a server-quoted maximum per individual response. Each pack shows the price and grant and reserves five percent of the price after budgeted direct costs and full redemption. The assessed response and measured Standard inference charge commit together. Keep payment and usage metadata separate from practice content. Reversals and expiring holds must preserve account boundaries and prevent duplicate spend. The option starts disabled. The business payment and dedicated hosted provider configuration must be verified before launch. New purchases require a verified USD cost budget, and outstanding paid balances and payment events remain supported when purchases are paused.

## Packaging, deployment, and publication

Portable Python sidecars must use pinned upstream artifacts and verified checksums. Target selection must be exact, archives extracted safely, cache identity bound to all relevant inputs, and executables named for Tauri's target convention. Native packages must be installed or extracted safely and exercise the packaged desktop shell, gateway startup/authentication/shutdown, catalog, provenance, and required real backend-family smokes.

Normal continuous integration and unsigned build workflows use read-only permissions and cannot publish a release. Deployment to Cloudflare must use the authoritative `enfant-interieur/therapy-deliberate-practice` fast-forward `main` only after the integrated commit passes all required gates and deployment is explicitly authorized. Desktop publication remains separate and requires protected environments, credentials, signing/notarization evidence, checksums, attestations, and explicit publication authorization.

## Acceptance evidence

Completion requires:

- Node 24 lint, strict type checks, unit/integration tests, production builds, and production-reachability dependency audit;
- routed browser tests covering all learner, account, help, administrator, standard-practice, minigame, trust, privacy, failure, recovery, keyboard, language, and responsive story groups;
- Python 3.12 lock validation, Ruff, deterministic gateway/model/security tests, generated catalog checks, and bounded real library-path integration evidence;
- Rust formatting, Clippy/check, unit tests, and desktop interface tests;
- workflow syntax and permission review, release metadata checks, exact-commit continuous integration, and required unsigned native target receipts;
- direct evidence that validated improvements and production-only behavior coexist without regression;
- structured independent review with no unresolved Critical or High finding.

Small fixture models prove backend integration, not full production-checkpoint output quality. A support or publication claim remains limited when its native, credential, hardware, or protected-environment evidence is unavailable.

## Finite score boundary

Port implementation, all-user-story testing, technical readiness, product quality, and code-publication readiness reach 100 only when every applicable checklist item above has direct evidence and no unresolved Critical or High finding. The scores summarize finite evidence coverage; they are not a claim of universal perfection.
