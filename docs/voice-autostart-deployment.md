# Voice screen-share auto-start patch

Modified version: Backspace 1.5.2-voice-autostart.1.
Upstream base: 9e7e224cb79eaba376100d66f8f37381a5c55540 (v1.5.2).
License: AGPL-3.0-only, unchanged; see LICENSE and NOTICE.

## Scope

Browser source selection publishes the captured stream immediately after native
browser consent, including when the selected tab becomes active. Electron
retains local preview and a separate Start button. Quality and audio are set
before selecting the browser source. Closing setup during selection discards
late capture. A changed room aborts before publishing. Publication failures
release staged capture. No server, database, LiveKit, auth or permission changes.

## Build

Use the pinned pnpm version from package.json and the frozen lockfile:

```sh
pnpm install --frozen-lockfile --filter @backspace/web...
pnpm --filter @backspace/web exec vitest run
pnpm --filter @backspace/web build
python3 scripts/package-voice-source.py
docker build -f Dockerfile.voice-autostart -t backspace-voice:1.5.2-autostart.1 .
```

The overlay image starts from the exact immutable upstream digest currently
running on Voice. Only web assets and source-offer metadata change. The complete
modified corresponding source is served by the application at
https://voice.shwift.ru/source/backspace-voice-autostart.tar.gz. Re-run the source
packager after every frontend build (the build replaces dist).

## Deployment and rollback contract

Before deploying, back up the current stack definition and image ID, take a
consistent SQLite snapshot with the project's snapshot tool, and keep the
original image available. Do not dump the runtime environment or credentials.
Replace only the application image; preserve ports, env references, volume and
LiveKit service. Pin the custom tag rather than latest. Schedule the application
restart with the operator because active sessions may reconnect.

Rollback application image:
`ghcr.io/thezwiss/backspace@sha256:1dd2b281a964bbb83c9e57723e56287cd1a77a2255e397f7a9d9a0ea213d2980`.
No schema migration is introduced by this patch. Restart only the application
with the original image for rollback; do not restore the live data volume unless
a separate verified incident requires that.

## Acceptance

Automated checks are not a substitute for browser acceptance. In an actual
voice call with another participant, select a different browser tab, keep focus
on that tab, and verify the other participant receives frames without any second
click in Voice. Check audio, browser Stop sharing, cancelled picker, error/retry,
and voice room changes. Verify health, instance sourceCodeUrl, source archive,
and that users load the new hashed assets (reload stale PWA tabs when needed).
