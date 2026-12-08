# Backspace Custom — Profile Studio MVP

Functional extension on `feature/profile-studio-mvp`, based on frozen Interface Studio commit `84cfece8be2d30d1c51ed17ed7f6c8865d8b8c24` (upstream v1.5.2). Production is not modified. Visual Fidelity Pass is a separate, subsequently authorized stage, not implied by functional test success.

## Reuse, not a second profile system

Existing AccountPanel, authStore action and `PATCH /api/users/@me` remain the sole save path. Existing uploads/ImageCropModal/banner/accent/avatar color/bio/name/custom status/real presence are reused inside one interactive workbench. App-owned preset buttons provide background gradients, avatar frames, name/status treatments and decorations; the same presentation helper renders live preview, public modal and popout. No dependency added. Desktop preview stays alongside controls; narrow layouts put compact preview before controls and keep it visible on sufficiently tall screens.

Draft changes are private until Save. Cancel (existing Reset action) restores the current server baseline. Reset styling is itself a draft change: it resets style/accent/avatar-color, not uploaded images; saving it uses null/default. Save failures retain draft. Same-account WS changes adopt only untouched fields and never discard other dirty fields/uploads. Successful acknowledgement normalizes only unchanged submitted text, retaining edits made while awaiting.

## Bounded data contract

[Shared codec](../packages/shared/src/profileStyle.ts) accepts exactly six keys: `version: 1`, `background`, `frame`, `name`, `status`, `decoration`, each from fixed enums. No user CSS, HTML, JS, SVG, URLs, classes or font imports. Extra keys/unsupported version/invalid enums fail closed at request and render boundaries. SQL stores canonical JSON or NULL; all-default objects collapse to NULL. Invalid/legacy stored data renders ordinary Backspace defaults.

[Migration 0032](../packages/server/drizzle/0032_profile_studio.sql) only adds nullable `users.profile_style` TEXT. Omitted PATCH/protocol field preserves existing state; explicit null clears it. Native/detached self-service retains existing ownership rules, live replicas403. User deletion clears style. Existing profiles/auth/activity/presence are not replaced.

## Federation and concurrency

Existing sanitized User, `user_updated`, signed lookup, profile snapshots/outbox and verified attach carry optional style. `(homeUserId, homeInstance domain)` scopes identity, never a global user ID. Source/home attribution and positive safe-integer version are validated before effects. Versioned receive commits use SQLite ownership + strict newer-version predicates after asynchronous assets; older completion cannot resurrect reset or revert timestamp. File cleanup occurs after successful commit; losing events dispose only their newly downloaded unique files.

Initial style bootstrap accepts only the actual authenticated home, exact claimed/stored canonical identity and no stored style/version. Its SQL commit additionally fences captured homeID/home/version, nondeleted/nonorphaned row and empty style; forwarded third-party snapshots cannot fill another home's style, even on global-ID collision. Reattach pull cannot overwrite a later versioned update or changed binding.

Canonical client cache preserves omitted legacy style but honors explicit null. Public modal refreshes native Discover snapshots on open; HTTP refresh cannot overwrite a canonical entry changed by WS during the request. Remote snapshot IDs/assets retain original serving-instance routing; only asset-free style is adopted from canonical home cache. WS fan-out remains relationship-scoped: unrelated discovery viewers get fresh data on open/reload, not global broadcasts.

## Verification and evidence

Required gates: root/scoped strict TypeScript, strict i18n check, lint, full application build, complete server/web Vitest suites, independent static review, actual two-user browser save/public/reload/reset/cancel/mobile, fresh/existing DB migration and separate rollback restore. Functional gates passed: root strict typecheck (including existing script workspaces and i18n), lint, complete build, server1535 tests/156 files and web1717 tests/175 files. Locked workspace dependencies were installed without lifecycle scripts to resolve the initial missing script-tool environment; no manifest/lockfile or dependency change. Source-package exact commit/hash is recorded separately after the checkpoint commit to avoid self-referential archive metadata.

Actual two independent Chromium contexts passed: private drafts before Save, real AccountPanel Save, other-user Discover/public profile, relationship-scoped live WS style and null reset, cancel restores saved baseline, keyboard Enter activation, both-client reload persistence, reloaded editor loads server style,375×812 native pointer presets without forced clicks and0 horizontal overflow,1440×1000 two-column preview and0 horizontal overflow, reduced-motion choice transitions0.00001s. Real screenshots were visually inspected; this is functional evidence, not acceptance of the subsequently requested premium Visual Fidelity Pass. Mobile sticky interception found during real pointer testing was fixed with measured preview scroll margins rather than forced clicks.

Verified isolated migration evidence: genuine Drizzle migrator applied fresh DB and an old18-migration snapshot clone to19, integrity `ok`, all new column values NULL, existing identity/profile/password fields byte-for-byte unchanged in upgrade clone, second migration run idempotent. Pre-migration snapshot was restored into a separate disposable file retaining18 migrations. Live development uses only disposable accounts/data; the earlier runtime color changes are ordinary authenticated PATCH activity, not asserted to be migration invariants.

Independent reviews found and led to fixes for bootstrap home spoof/collision, delayed reset/version races, captured identity rebind, missing Discover style, stale public modal refresh, full draft preservation and trim-ack synchronization. Deterministic tests exercise delayed network awaits, not merely sequential assertions; AccountPanel/modal tests mount actual stores/actions rather than only a synthetic wrapper.

Physical microphone/camera/native-picker/two-device LiveKit, Electron and actual two-peer staging HMAC delivery are **NOT RUN** in this local environment. Full federation regression unit/integration tests are separate evidence, not substitutes for deployed cross-instance media. [Isolated staging media-smoke runbook](staging-media-smoke.md) is prepared, not a deployment/PASS.

## Source, staging and rollback

Profile changes require the full root [Dockerfile](../Dockerfile): shared/server/migrations must ship with the frontend. [Dockerfile.custom](../Dockerfile.custom) remains an Interface-only frontend overlay and is invalid for this server feature.

Generate full matching AGPL source with `python3 scripts/package-voice-source.py --custom` after committing the tested clean revision. Archive includes complete Git source and a SOURCE_BUILD manifest with commit/dirty flag. Package only tracked/explicitly allowed source, never private data/uploads/.env/node_modules. Root Dockerfile does not automatically bake the archive: mount the generated source directory read-only in the distinct staging container or host the exact artifact separately, configure BACKSPACE_SOURCE_URL and BACKSPACE_COMMIT, and verify HTTP SHA256.

Rollback code reference is the frozen Interface commit; schema rollback uses the verified pre-migration snapshot and matching old image only in isolated staging. An old server is not a migration-history downgrade mechanism. No production deployment, image change, restore or volume operation is authorized here.
