# Backspace Custom — Interface Studio MVP

## Scope and baseline

Authorized stages 0–1 only. Interface Studio extends the existing Appearance
settings in Backspace; it is not a separate client or plugin framework. Base:
upstream v1.5.2 (`9e7e224cb79eaba376100d66f8f37381a5c55540`) plus the accepted
browser screen-share autostart patch. Worktree `/home/allegnd/PC/backspace-custom`,
local branch `custom/interface-studio-mvp`; origin remains the official
https://github.com/TheZwiss/backspace. The original voice worktree is untouched.
No remote fork, push, merge, or history rewrite is performed automatically.

Current upstream release checked: v1.11.0. Its migrations 0029–0031 are an
independent upgrade project, not part of this visual MVP. Never use `latest`
as the runtime base of this frontend overlay or merge a different API version
without redoing compatibility checks. Keep the custom branch and upstream
separate; review upstream changes, port/cherry-pick customization deliberately,
then run the complete validation matrix. Preserve the voice patch as well.

## Working features

- Existing Settings → Appearance, with native accessible controls and a live
  chat preview beside controls on large screens, below them on phones.
- Aether Drift, Cyberpunk Neon, OLED Black using shared CSS variables.
- Six accent swatches plus a validated six-digit hex color picker. Custom action
  colours are darkened for white text; foreground/focus use a readable shade.
- Comfortable/compact spacing on real channel and DM message rows.
- Local animation switch, system reduced motion precedence, CSS and existing
  WAAPI hook integration, motion-aware explicit smooth scrolling.
- Immediate application, local persistence across reloads, cross-tab coherence,
  safe defaults for malformed stored data, warning on failed storage writes.
- Reset Studio to Aether/default accent/comfortable/animations on without
  resetting language, scale, profile, voice or account.
- en/ru/de/zh UI. No new dependency, API, database schema or federation event.

Existing banner/bio/accent/avatar fields and profile-card UI are not duplicated.
The current shared User type has no avatar-frame/profile-effect schema; those
would be stage-2/3 additions, not features to pretend already exist.
Public profile and space data remain server-owned. This stage changes only the
client presentation. It never broadcasts your appearance to other users.

## Build and run safely

Node >=22.12, pnpm 10.34.3. Use a fresh checkout/worktree and a local-only DB;
never copy production secrets or mount `backspace_backspace_data` in dev.

```bash
pnpm install --frozen-lockfile --filter @backspace/web... --filter @backspace/server...
pnpm build:shared
pnpm --filter @backspace/web typecheck
pnpm check:i18n
pnpm --filter @backspace/web test
pnpm build:web
python3 scripts/package-voice-source.py --custom
```

On this workstation pnpm needs workspace-local tool/cache directories:

```bash
export XDG_DATA_HOME=/home/allegnd/PC/.tool-data
export XDG_CACHE_HOME=/home/allegnd/PC/.tool-cache
```

Start both real processes with an independently generated local JWT key:

```bash
export JWT_SECRET="$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')"
export HOST=127.0.0.1 PORT=3005 DOMAIN=localhost:3005
export PUBLIC_ORIGIN=http://localhost:3005
export DB_PATH="$PWD/data/backspace.db" UPLOAD_DIR="$PWD/data/uploads"
export BACKSPACE_SOURCE_URL=http://localhost:3005/source/backspace-custom.tar.gz
export BACKSPACE_COMMIT=9e7e224-custom-mvp-1
pnpm dev
```

Frontend http://localhost:5173 (Vite proxies /api and /ws), backend
http://127.0.0.1:3005. Register disposable local users; do not use production
credentials. No LiveKit server is wired into this dev example. A passing build
or mocked media test is not proof of an actual microphone/video call.

## AGPL source offer and reproducible overlay

Keep LICENSE, copyright headers, package notices and the existing source link.
After every build, regenerate the corresponding source archive. The packaging
script includes tracked source and an explicit allowlist of new source; it
refuses unexpected untracked files. It excludes ignored DB/uploads/secrets,
node_modules and dist. Do not force-add these files to Git. The full archive
includes the custom UI, voice patch, build scripts, lockfile and documentation.

```bash
docker build -f Dockerfile.custom -t backspace-custom:1.5.2-mvp.1 .
```

`Dockerfile.custom` changes only web assets and source metadata atop the exact
immutable original v1.5.2 image. Server, migrations, auth, uploads and LiveKit
runtime stay unchanged. The archive is served at `/source/backspace-custom.tar.gz`;
`BACKSPACE_SOURCE_URL` points to that URL on voice.shwift.ru. For a different
staging host override it to the staging origin. If production Compose explicitly
sets BACKSPACE_SOURCE_URL or BACKSPACE_COMMIT, override those too so it does not
mask the image metadata. Confirm public source download and archive byte/hash
match BEFORE accepting deployment. Do not claim an upstream URL offers modified
corresponding source. Build artifacts and source offer must correspond exactly.

## Production boundary and safe future deployment

**This task does not deploy.** Read-only audit confirmed stack 80 on endpoint 3:
`backspace-voice:1.5.2-autostart.1` healthy, LiveKit
`livekit/livekit-server:v1.9.11` unchanged, volume
`backspace_backspace_data:/app/data`. No production files or DB were modified.

When deployment is explicitly approved:

1. Read the current stack, not an old saved Compose. Preserve environment values
   in memory, never print them or put them in a source archive.
2. Save the exact current Compose/image ID as the rollback target. Before restart,
   use the server snapshot command inside the application container:
   `node --import tsx/esm src/scripts/snapshot.ts`, cwd `/app/packages/server`.
   Confirm exit 0 and backup path. Back up upload storage too before any future
   schema/media change. This MVP needs no new migration or DB restore.
3. Build/load the custom image and test it with a separate disposable volume and
   loopback port. Never run two application containers against production SQLite.
4. Change ONLY the application image reference (prefer pinned image ID/digest),
   plus source metadata if overridden in Compose. Keep LiveKit, ports, networks,
   volume and credentials. No prune, repull or `latest` update.
5. Verify app health, login/chat/DM, user settings on desktop/mobile, native media
   capture auto-start, PTT/microphone/video, public source download and metadata.
   Use two clients for interaction; no federation protocol changes were introduced,
   but a federated room/identity smoke is still valuable before promotion.
6. On failure restore the saved image/Compose without deleting volumes or data.
   Rollback image for this task's observed production is
   `sha256:3f31a0c4308d9eda28fe9826c3d23509e0fa97a086a369a778ce66a0c44225d3`
   (accepted autostart build), NOT upstream `latest`. Re-read it before deployment.
   An ordinary image rollback must not restore/overwrite the DB unnecessarily.

The old client safely ignores the local `backspace-appearance` record. If a
visual setting causes trouble, reset Studio or remove only that storage key;
never clear all browser storage, since it contains authentication.

## Acceptance checklist

- Open Appearance, use keyboard arrows between themes and tab through controls.
- Confirm actual app surfaces change, not only preview; choose black/white custom
  accent and confirm links/active nav/focus remain readable.
- Change density in a channel and DM; verify replies, media, reactions and scrolling.
- Reload/reopen settings: all four options retained; language/scale remain intact.
- Off removes decorative motion; OS reduced motion wins even if switch is on.
- Reset restores original Aether tokens, clears overrides, leaves account/voice intact.
- Test 375/390px phone and desktop; no horizontal overflow, controls/preview reachable.
- Existing TypeScript, i18n, scoped ESLint, production build and full frontend tests.
- Real media/voice/federation requires a configured isolated integration environment;
  do not substitute mocks or health checks for this manual matrix.

## Verification evidence — 2026-10-14

- PASS: full frontend Vitest, **171 files / 1692 tests**; includes accepted
  media-capture regression tests and four new Studio/motion test files.
- PASS: full `pnpm lint` (max-warnings 0), strict web TypeScript, i18n check,
  production `pnpm build:web`, `git diff --check`.
- PASS: `pnpm dev` starts the real backend :3005 and Vite :5173 with an isolated
  SQLite DB; actual login, channel creation, message/reply and bidirectional DM
  through two disposable accounts succeed. Browser renders the actual channel;
  compact row padding is 1px 16px, same as preview, in both channel and DM.
- PASS: browser theme/accent/density/motion roundtrip through reload; OLED surfaces
  are 0 0 0; reset restores Aether/comfortable. Phone at 390x844 has no horizontal
  Studio overflow after the existing screen-entry transition settles; preview is
  reachable by scrolling. Also verified at 375x812: one 335px Studio column,
  zero overflowing descendants. Desktop verified at 1336x1246 and 1440x1000.
- PASS: keyboard arrows select native theme radios, focus-visible outline 2px;
  OS reduced motion yields CSS transition duration 0.00001s even with switch on.
- Independent read-only review: no P1, one P2 (black accent hid links/nav/rings)
  found and fixed using separate foreground/fill tokens. Regression tests now
  cover black/near-black and foreground contrast; restarted real Tailwind runtime
  confirms OLED black fill stays 0 0 0 while login link/focus ring are 154 154 154.
  Also preserved local-animation-off happy/farewell still frames.
- Source archive allowlist verified; local public source metadata points to the
  custom archive, not upstream. Its download hash is checked separately.
- PARTIAL: voice/PTT/screen-share correctness has the existing regression suite,
  preserved accepted patch, and earlier production acceptance. New physical
  microphone/camera/native-picker/two-client LiveKit calls NOT RUN in this
  isolated MVP (no dev LiveKit configured). Cross-instance federation and full
  Electron-package smoke NOT RUN. Docker image build/deploy NOT RUN here.
- Existing Vite config-loader, ineffective dynamic-import and large-chunk warnings
  remain; no new lint/typecheck failure. Tests log expected mocked error paths.

## Subsequent stages (not implemented here)

Profile Studio: extend the existing account/profile fields, banner uploads and
profile-card rendering rather than reimplementing them. Add only bounded,
versioned public styling fields with server validation, authorization, live
editor draft/preview, save/cancel/reset and a schema migration plus rollback.
Existing uploads already preserve animated GIFs server-side (`sharp` animated
mode), resize avatar/icon to 256px and banners to 1280px; general upload cap is
100MB by default, but federation profile-asset fetch is capped at 8MiB. The crop
export path defaults to WebP, so an animated profile flow needs explicit design;
these limits do not imply arbitrary animated/video profile assets are supported.
Integrate every existing profile query, WS `user_updated`, monotonic
`profile_update` relay/hydration/initial sync path; the home server owns profile
writes and replicas reject edits. Preserve detached-account authority guards.
Use homeUserId+homeInstance for identities, and default missing/unknown
fields on old/remote clients. Verify from a second account and another instance.

Advanced: additional palettes, bounded animated assets, avatar frames/decorations,
profile presets, Space Studio with real server-side permission checks and
accessibility priority, voice presentation improvements using existing LiveKit
state. No media transport rewrite, arbitrary CSS/HTML/JS, achievement minting or
plugin architecture is justified by the current MVP. GIF/video playback controls
are a separate media-accessibility scope, not the interface-animation switch.
