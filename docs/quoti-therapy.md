# Quoti Therapy

Quoti Therapy continues the existing Therapy Deliberate Practice application. Both [quotitherapy.com](https://quotitherapy.com) and [therapy-deliberate-practice.com](https://therapy-deliberate-practice.com) serve the same Worker, database and object storage. The new address is canonical for search and link previews. Each www address redirects to its own apex and keeps the full path and query.

Accounts, history and credits are shared. Sign-in cookies, drafts, local AI settings, device permissions and other browser storage stay on their original site. A returning learner can keep using the previous address, including with an older local gateway, or sign in on the new address and configure it there. Do not copy browser tokens across origins. Verification, password reset and checkout return to the site that initiated the request. The verified email sender and existing webhook stay unchanged.

## How practice fits together

The priorities below were selected from the project requirements and the existing learner journey. A separate ranked backlog was unavailable. Each item has a learner-facing action.

| Feature | Where to try it | Behaviour |
| --- | --- | --- |
| Daily exercise | Library → Today’s exercise | Rotates through published tasks in the current language by Zurich calendar day. |
| Guided paths | Practice paths | Orders available exercises in common factors, systemic therapy, schema therapy and ACT. A path can have one step. Empty paths stay hidden. |
| Bookmarks | Library or exercise detail | Keeps up to 100 distinct exercises in the learner’s saved list. |
| Queue | My practice | Orders up to 24 exercises independently of bookmarks. A learner can move or remove entries. |
| Spaced review | My practice | Schedules another try after one day for a miss and after 3, 7 or 14 days for successive successful practice days. Repeating the same day cannot advance the interval twice. |
| Weekly goal | My practice | Allows an optional goal of 1–35 completed responses. The week runs Monday to Sunday in Zurich and counts repeated responses. |
| Compare attempts | History | Shows private feedback side by side. Numerical changes require matching prompts, difficulty and evaluation provenance. |
| Focused retry | History → feedback | Lets the learner choose a criterion and return to the same available prompt. The server rechecks ownership and availability. |
| Portraits | Profile | Offers 32 optional Quoti illustrations. Changing the portrait preserves unsaved profile edits and the learner’s sharing choice. |
| Credit activity | Settings and practice | Distinguishes reserved and available credits, shows estimated coverage at the current quote and keeps the latest receipt visible through reloads when browser storage is available. |

The plan uses an exercise ID for each entry. Publishing changes can affect availability, path order or the daily suggestion. A path orders practice opportunities and makes no assessment of clinical competence. Review dates use recent recorded activity and never trigger paid work. The profile trend chart labels its UTC weeks independently of the Zurich practice calendar.

## Private practice progress

The header shows the learner’s level, total XP and progress toward the next level. At the narrowest widths it shows a level badge and the progress bar. The drawer also opens the collection. Mica, a small otter, has six illustrated looks at levels 1, 2, 4, 7, 12 and 20. Twelve illustrated trophies each explain what unlocks them. The otter and pins are original artwork in `apps/web/public/quoti/progress`. The two-chair logo remains the application identity.

Each completed response earns 35 XP, including earlier responses and retries. The first completed response in each exercise adds 15 XP. The API uses existing completion counts across individual and group practice. Clinical ratings, purchases and balances do not affect XP. The Earn XP tab lists the 27 other activities, their values and daily limits. These limits reset at Zurich midnight. Level progress continues after the last illustrated look.

Guest activity stays in that browser, separately from any account. A signed-in activity sends its name, Zurich day and numbered slot to `/api/v1/me/progress`. Each account has at most one counter row for each activity. Replaying a numbered slot cannot award it again. The retry queue stays in memory for that session. Reloading while an activity is unsynced can lose its bonus. Completed response XP remains recoverable from server records. Progress has no monetary value and is never shared in public profiles. Activity counters contain no audio, transcripts, exercise IDs, feedback or card information.

## Spoken French

The seed and the writing prompts use French that can be read aloud. The `spoken_task_examples` view corrects the six original French lines without rewriting the source records referenced by attempts, sessions or games. It matches the original wording exactly. A manually revised line is left alone. The published recordings are keyed by the corrected text. On the live site three existing recordings already used the full word, and a spurious extra syllable was trimmed from the fourth. The remaining two lines did not have shared recordings. The original audio objects are preserved.

## Account and payment boundaries

- The server derives ownership from the authenticated session. The extra `X-Practice-Owner` check protects a browser that switches accounts mid-request. It grants no access by itself. The wallet and checkout use the same account check. The plan API at `/api/v1/me/practice-plan` checks an expected revision, with conflicts requiring a refresh before another save. Input limits live in `packages/shared/src/practicePlan.ts`.
- A profile save requires the active account and the name, bio and visibility originally loaded by the editor. A single conditional database update rejects a stale draft. Text-only edits leave visibility untouched. If another tab has already saved a change, copy any draft you want to keep, reload and review the new settings.
- New profiles are private. Existing sharing choices remain in force. Public scores use trusted evaluations of published exercises for people who opted in. Private activity, goals, saved items, queue entries, email addresses and game history stay outside public rankings. Personal progress can include locally evaluated attempts.
- The private feedback endpoint returns rubric feedback without sending audio or the transcript for comparison. A retry references a previous attempt. The normal evaluation and consent rules still apply. Opening the plan, choosing a path, changing the portrait or trying the scripted public rehearsal costs no credits.
- The header and drawer link to `/credits` before and after sign-in. The public shop shows the same offers that verified learners can buy through hosted Stripe Checkout. Only authenticated learners can load their wallet or create orders. The UI follows server capability and the active account. Browser balances and stored receipts never authorize spending. Test purchases and provider events with the existing fixtures. The checks here create no real payments. See [Practice Credits](billing/practice-credits.md) for the credit ledger and the tab-local return to the last exercise.
- Continue to use the existing authentication providers and public return paths. Keep private session IDs, personal feedback and credentials out of shared links.

## Artwork and accessibility

The library opens with a fictional client’s first line and a guided response exercise. A left drawer puts the same actions, the illustrated QuotiFamily switcher and account preferences in reach at every width. The original illustrations pair ink outlines with apricot, honey and sky blue. Warm ivory, indigo and terracotta carry through to the practice controls. The same shortcuts open daily practice and the 3D room. The quote uses Fraunces, the interface uses Manrope and the wordmark uses Space Grotesk. Practice and 3D playback keep the speaker in focus. The day and night themes include labels, visible keyboard focus and feedback beyond colour. Charts provide keyboard navigation and text equivalents.

- The original emblem in `public/quoti/mark.svg` pairs the two chairs in the practice room with a speech bubble. The same artwork identifies the app in the family switcher, browser tabs, home screen icons and offline rehearsal. The mark is separate from the learner’s optional portrait. Regenerate the 1200 × 630 link preview with `node apps/web/scripts/render-share-card.mjs` after changing the mark, room painting or fonts. It uses the local assets and never opens a learner session.
- The four responsive `public/artwork/conversation-*.webp` files and twelve separate `public/quoti/art/` illustrations were prepared from original Image Gen artwork for this app. History and Settings use the journal and headphones paintings of the same lakeside room, each with a 600 or 1216 pixel version. Only the requested image sizes load. These are illustrations of fictional settings.
- The 32 portraits reuse QuotiLearn’s two illustrated portrait sets documented in its `docs/artwork.md`. The product switcher uses the family’s existing QuotiLearn, QuotiPsy and QuotiDoc marks. Assets live in this project so navigation never depends on a sibling checkout.
- Fonts are served locally. Keep the accompanying OFL files in `apps/web/public/quoti/fonts/` with the fonts. The rehearsal export also works offline. See the [avatar guide](../scripts/avatar/README.md) for source assets, scene controls and the standalone build.

## What changed in the browser

The catalogue can switch between an expandable list and illustrated cards. It stores only the view choice in browser storage. Back to library restores the selected exercise in the filtered results. The private profile groups account identifiers in a disclosure and links directly to progress. The History totals follow the current exercise filter.

The progress view uses an SVG line chart, labelled bars and a difficulty chart with text equivalents. The former profile insights JavaScript chunk measured 354.54 kB minified and 113.04 kB gzipped in the production build. The new chunk measured 9.68 kB minified and 2.81 kB gzipped, plus 1.53 kB of gzipped CSS. These figures describe that chunk only. They exclude shared libraries, fonts and page artwork.

The 3D rehearsal loader extracts motion timing from the synthetic clips during download. A valid track can be used when playback starts, even if graphics startup would have delayed a second file read. The ordinary exercise analyser still handles private recordings and any rehearsal clip without a usable track. The graphics quality settings stay unchanged.

## Verification and release

Use Node 24 and the root lockfile. After installing dependencies, uv for the Python gateway tests and the Playwright Chromium and WebKit browsers, run these checks from the repository root.

```sh
npm run build
npm run test:practice
npm run test:release
npm run typecheck -w apps/web -w apps/api -w apps/worker -w services/local-runtime-suite/desktop
npm run lint -w apps/web -w services/local-runtime-suite/desktop
npm test -w apps/web -w services/local-runtime-suite/desktop
npm --prefix services/local-runtime-suite test
(cd apps/api && node --test --import tsx tests/*.test.ts)
(cd apps/web && CI=1 ../../node_modules/.bin/playwright test --workers=1 --grep-invert "existing deployed HTTPS origin")
npm run audit:production
```

The build bundles the Worker in dry-run mode. `test:practice` runs the compiled UI and Worker on a local Miniflare instance with disposable accounts, a fresh D1 database and blocked external requests. It checks English desktop Chromium and French phone-sized WebKit, including save conflicts, privacy, long histories, keyboard-accessible controls and layout. No production account, provider key or live checkout is needed. A single browser worker avoids competing software renderers during 3D checks. On a Mac, set `AVATAR_METAL=1` for a second pass using hardware acceleration.

For a release, keep the existing application and apply the [practice plan migration](../apps/worker/migrations/0022_practice_plans.sql), [spoken French view](../apps/worker/migrations/0023_spoken_french.sql) and [private activity counters](../apps/worker/migrations/0024_practice_activity.sql) in order before serving the updated API and web assets. The existing Worker release script runs migrations before deployment. The web assets and API must be released together because the wallet now requires the account precondition. A tab running an older build may need to reload before using credits. Preserve the tables and view if rolling back code so learners retain their plans and participation. Check both languages, sign-in and an account switch, plan persistence, rehearsal sound, a public profile and the current credit mode on the existing origin. Verify the custom domain changeset retains the legacy www origin, with no removals or conflicting records. Test both apex addresses and www redirects before updating family links. External sign-in providers require registered callback URLs for both hosts before activation.

The Worker dry run warns that Smart Placement combined with worker-first asset handling can add latency to static requests. Smart Placement remains enabled. After a release, measure the time to the first library image and 3D frame from the actual audience regions before changing routing.
