# Isolated staging media-smoke (Interface / Profile Studio)

Production `voice.shwift.ru`, Portainer stack80 and its volumes/secrets/LiveKit are out of scope. Do not run the root production Compose or any deploy.sh against that environment.

## Frozen baseline

Interface Studio commit: `84cfece8be2d30d1c51ed17ed7f6c8865d8b8c24`, branch `custom/interface-studio-mvp`. Working tree was clean before `feature/profile-studio-mvp` was created. It includes the previously accepted browser screen-share autostart fix.

## Prepare isolated staging

1. Use a distinct Compose project `backspace-custom-staging` and **fresh named volumes**, never `/app/data` from production or a copy of production accounts. Use two disposable users and a fresh JWT secret / LiveKit API key/secret generated locally; never commit secrets.
2. For profile changes build the **whole application from source** (root Dockerfile), including shared/server/Drizzle files. `Dockerfile.custom` is a frontend-only Interface Studio overlay and is NOT valid for Profile Studio server changes.
3. Give staging a distinct localhost port (e.g.7305) or separately approved HTTPS hostname. Camera/screen capture requires a secure context (localhost is permitted); a LAN HTTP address is not sufficient. No production Caddy/ports80/443 modifications.
4. Use a separate LiveKit instance pinned to `livekit/livekit-server:v1.9.11`, with its own room namespace and ports (e.g.7885 signalling,7886 TCP ICE, bounded UDP7890–7900). Set the existing app `LIVEKIT_URL` to an endpoint reachable by BOTH browser and server, with matching `LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET`. This version has NO separate internal-URL setting: do not invent `LIVEKIT_INTERNAL_URL`. Resolve container/host DNS/routing explicitly before launch (localhost inside a bridge container is not host localhost). Do not point to production LiveKit.
5. Generate matching full AGPL archive with `python3 scripts/package-voice-source.py --custom` after the frozen source revision is committed. Root Dockerfile does not automatically bake this archive: mount the generated source directory read-only at `/app/packages/web/dist/source` in ONLY the staging container, or host the exact archive separately. Do so before server startup (static routes are registered then). Set `BACKSPACE_SOURCE_URL` to that staging source endpoint and `BACKSPACE_COMMIT` to the tested revision. Validate downloaded archive SHA256 and confirm shared/server/0018/docs/frontend files are present.
6. Check application health, fresh SQLite migration history and pre-migration snapshot for upgrades. Document stage image ID, app/LiveKit health, device/browser versions and smoke results without credentials.

This preparation is a runbook, not evidence that hardware media or a staging deployment has run. Local code/runtime tests remain separate gates. Remote staging requires an approved host/hostname if none exists.

## Two-client hardware checklist

Use two browsers/devices, not mock MediaStream only. User A and B join the same isolated voice channel.

- Both receive audio; verify mute/unmute, deafen, reconnect and channel leave.
- Camera publishes and remote video renders; stop/restart releases hardware.
- PTT: starts muted, key-down transmits, key-up stops, no stuck transmission on blur.
- Screen-share picker: select window/screen → actual remote stream starts without a second publish action (accepted autostart behaviour). Cancel picker never publishes or leaves a pending spinner. Stop share and re-share work.
- System audio where the browser/platform supports it; unsupported capability is explicit PARTIAL, not FAIL by assumption.
- Switch Interface themes/density/motion, open Profile Studio and other-user profile while in the call; voice/screen stream and controls continue functioning.
- Save profile A; client B sees the changed public card without relying on A's local draft. Reload both. Cancel and reset checks; mobile profile remains usable.
- On server restart/reconnect no zombie room participant, duplicate tracks or stuck UI.

For each step record PASS/FAIL/PARTIAL/NOT RUN plus actual observable evidence. Empty checks are NOT RUN. Physical microphones/camera/native-picker/two-client LiveKit have NOT RUN in the earlier isolated Interface Studio development environment.

## Teardown / rollback

Stop only the explicit staging project. Keep disposable DB snapshot and tested image for reproducing failures; never run unqualified `docker compose down`, prune, or `down -v` on a shared daemon. The committed Interface Studio branch is the code rollback reference. A schema upgrade rollback must use a verified snapshot **in staging only**; do not assume an older server safely downgrades migration history. No production image/DB restoration is authorized by this runbook.
