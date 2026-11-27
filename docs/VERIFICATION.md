# Verification

Initial checks: 2026-10-30. Subsequent live checks are dated below.

## Completed

- TypeScript type checking passes.
- Production Vite build passes.
- Worker deployment dry run passes against the production configuration.
- **34 automated tests pass** using a real local Firebase Auth emulator and isolated D1 storage, including bulk catalog permissions, idempotency, DLC rejection, write-budget rollover, runner leases, indexed search/facet maintenance, platform/genre label compatibility, and matching differently spelled titles by Steam product identity.
- Local HTTP checks return 200 for the homepage, configuration, home data, and mobile-platform catalog filtering.
- Initial hosted HTTP checks on 2026-10-30 returned 200 for the homepage, home data, catalog filtering, Top 50, configuration, and artwork at the original deployment address.
- [GitHub CI](https://github.com/saimadhav10/game-reviews/actions/runs/41018377325) passes the test, type-check, build, and Worker bundle checks.
- The initial catalog seed contained 14 real game metadata records and no seeded community scores, reviews, or votes. The hosted catalog is now expanding through the bulk import documented below.
- Local administrator setup succeeds without creating a production account.
- Local environment files, credentials, dependency directories, and runtime database state are ignored by Git.
- Production Firebase configuration responds successfully: email/password and Google are enabled, the website hostname is authorized, and the live application uses the real project with no emulator.
- The production Google Cloud billing API confirms `billingEnabled: false`.
- Starter release dates were checked and corrected to parse calendar dates in UTC, independent of the developer machine's time zone.
- Published artwork was visually inspected for legacy website branding. All 14 games and 28 deployed artwork URLs were checked against the clean local assets; the catalog importer now uses only game artwork.
- The header includes a keyboard-accessible light/dark toggle. The initial theme uses a saved browser preference or the device preference, applied before the app renders. Six production-bootstrap preference/storage scenarios and 12 light/dark text contrast combinations pass programmatic checks. Page scrollbar styling preserves scrolling; nested discussion, tab, and dialog scrolling is retained.

## Tested behavior

Authentication and project/session boundaries; guest/admin permissions; verified-email requirements; decimal rating validation and updates; average ranking and tie-breaking; ranking thresholds; pending-review privacy; approval and review revision handling; stale moderation decisions; pending and nested replies; unique, changeable votes; existing vote selection on different pages; rolling 24-hour highlight eligibility; consistent anonymous identity; game-suggestion approval/rejection; safe metadata URLs; manual catalog editing; optional Steam initiation and callback-state rejection; body limits and cross-origin write rejection; concealed spoilers and escaped user HTML.

## Not yet verified

- Full visual and responsive browser QA remain outstanding. The admin catalog was checked interactively on 2026-11-27; no comprehensive visual screenshot verification is claimed.
- Actual production email delivery, verification/reset flows, and a full live moderation journey still require browser checks. Owner sign-in and admin catalog access are verified.
- Publishing through the single-game IGDB import control has not been exercised in the production browser. Live bulk import and publication are verified.
- A real Steam login round trip: initiation and callback rejection are tested, but a user has not completed Steam sign-in in this session.

The privacy and terms pages are clearly identified drafts requiring owner-specific information. The Firebase emulator simulates authentication during local development; it is blocked on public hosts.

## Subdomain update — 2026-10-31

- Cloudflare confirms account subdomain `saimadhav` and the existing `gamereviews` Worker route is enabled.
- The current website is https://gamereviews.saimadhav.workers.dev. HTTPS checks using the native HTTP client passed for the homepage, catalog, account configuration, and Top 50 API. The catalog still contains 14 games, the theme initialization is present, and the production configuration uses the existing Firebase project without an emulator.
- Firebase Authentication authorizes the new hostname and no longer authorizes the old website hostname. Its managed email action handler remains unchanged.
- README links, the deployment guide, and the Firebase setup helper now use the new website address. The D1 database and Firebase project IDs are unchanged.
- A complete real Google sign-in and email action flow on the new origin still requires browser verification. Browser sessions and theme preferences are stored per origin, so visitors may need to sign in and select a theme again.

## IGDB connection and owner access — 2026-11-27

- The live Worker has the expected `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET` secret bindings, and its public configuration reports catalog imports enabled. No credential values are included in source control or these notes.
- The administrator setup helper initialized `ADMIN_UIDS` for the existing verified Firebase owner account. The owner completed sign-in, and the protected admin catalog became available in the browser.
- A search for `Minecraft` in **Admin → Game catalog → Import from IGDB** returned ten live provider results with platform and release information and import controls. This exercised Twitch token acquisition and IGDB requests through the deployed API.
- The search did not import a game or change community ratings. Publication through the import control and any larger catalog expansion remain separate work.

## Bulk main-game import — 2026-11-27

- Migration `0002_catalog_sync.sql` was applied to the production D1 database and Worker version `0ed28838-014b-418f-9a83-01c37c93db15` was deployed with the once-per-minute import schedule.
- The owner-authorized bulk import was started through the live admin catalog. IGDB reported **206,409** eligible entries: main games on Windows, Mac, Linux, Android or iOS, plus main games on other platforms with recorded provider community interest. DLC, expansions, mods, bundles and alternate editions are excluded.
- The first checkpoint showed 2,051 games on the public catalog page, up from 14. Public searches returned GTA titles and Android-filtered Clash of Clans and Clash Royale results. Newly imported games had zero community ratings.
- The baseline production data contained one real rating, zero reviews and zero comments. A checkpoint after 802 catalog games still had that rating, no orphaned ratings, and an accurate maintained catalog count.
- The desktop admin progress panel was visually inspected. The job retains its cursor, daily write allowance and lease in D1; admin controls support pause/resume and status polling. The full import remains in progress and is not represented as complete.
- Provider labels such as `Role-playing (RPG)` and `PlayStation 3` are normalized to the existing `RPG` and `PS3` filters. Both legacy and provider labels remain valid in filter URLs without rewriting existing game records.
- The 5,000-entry priority phase completed and the broader catalog pass began. A later public browser checkpoint showed **6,622 games**, with the existing real rating preserved, zero orphaned ratings, and the maintained catalog count matching the actual count. This is an in-progress checkpoint, not the final catalog size.
- Successful once-per-minute scheduled executions were observed in the live Worker tail. The import does not require keeping the admin page open.
- Migration `0003_catalog_steam_identity.sql` was applied locally and in production. Worker version `c21c973b-df5e-4316-87e0-e004170d5164` recognizes the same Steam product across title spelling differences. The guarded metadata correction `20261127_catalog_identity.sql` consolidated the unreviewed Baldur's Gate III duplicate into the original `baldurs-gate-3` URL; live queries confirmed a single canonical record with IGDB ID `119171`.
- The final production build and 34-test suite passed. Live HTTP checks covered catalog search, Android filtering, compatible PC/RPG filters, imported game details, authenticated configuration and community-only Top 50 eligibility.
