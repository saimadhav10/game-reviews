# Verification

Initial checks: 2026-10-30. Subsequent live checks are dated below.

## Completed

- TypeScript type checking passes.
- Production Vite build passes.
- Worker deployment dry run passes against the production configuration.
- **23 automated tests pass** using a real local Firebase Auth emulator and isolated D1 storage.
- Local HTTP checks return 200 for the homepage, configuration, home data, and mobile-platform catalog filtering.
- Initial hosted HTTP checks on 2026-10-30 returned 200 for the homepage, home data, catalog filtering, Top 50, configuration, and artwork at the original deployment address.
- [GitHub CI](https://github.com/saimadhav10/game-reviews/actions/runs/41018377325) passes the test, type-check, build, and Worker bundle checks.
- The development and hosted databases contain 14 real game metadata records and no seeded community scores, reviews, or votes.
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
- Publishing a game through live IGDB import remains to be checked. Provider authentication and live searches are verified with the configured Twitch credentials.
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
