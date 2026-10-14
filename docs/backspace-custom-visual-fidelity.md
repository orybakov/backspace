# Backspace Custom — Visual Fidelity Pass (2026-10-14)

## Scope and checkpoints

Separate branch `feature/visual-fidelity-pass`, based on frozen Profile Studio `e49a74bdd56a920b9b98c2b8569ec50b2b0da37d`, itself based on frozen Interface Studio `84cfece8be2d30d1c51ed17ed7f6c8865d8b8c24`. No production deployment, image/volume operation, restore or remote configuration change. No dependency/lockfile changes. Only local disposable users and a private space supplied browser fixtures. Profile/API/auth/federation contract remains unchanged in this pass.

## Actual visual work

Baseline pixels showed almost flat custom themes, low-contrast category labels, a cramped640px editor, oversized empty layout and weak public-profile hierarchy. Implemented shared material/edge/elevation tokens over existing RGB tokens, layered custom navigation/content planes, bounded static Cyberpunk violet/cyan lighting and true-black OLED with neutral elevations, calmer typography/spacing, readable selected/category state, dimensional room lobby, wider Studio workspace/cards and quieter profile decoration/metadata. Flat Backspace brand glyph remains unchanged.

No added animation library, image asset, new backdrop blur, continuous pointer/render loop or infinite decorative animation. Finite transform feedback inherits local animation-off and system reduced-motion. Actual empty-room status and existing Join callback remain authoritative; screenshot styling does not simulate connected media. Public Profile presets belong to the account and intentionally remain coloured even on another viewer's local OLED theme.

## Screenshot review, not only theme switching

Screenshots are real Backspace browser output at1440×1000,100% scale, not generated mockups. After captures wait for bundled fonts and settled frames and disable finite animations for stable stills. Baseline chat used compact density; final chat uses comfortable density, so these are qualitative design comparisons, not a pixel-perfect regression score.

Actual files under `/home/allegnd/PC/`:

| Surface | Baseline | Cyberpunk final | OLED final |
|---|---|---|---|
| Chat + channel list | [Cyberpunk before](</home/allegnd/PC/visual-before-cyberpunk-chat.png>), [OLED before](</home/allegnd/PC/visual-before-oled-chat.png>) | [Cyberpunk chat](</home/allegnd/PC/visual-after-cyberpunk-chat.png>), [channel list](</home/allegnd/PC/visual-after-cyberpunk-channels.png>) | [OLED chat](</home/allegnd/PC/visual-after-oled-chat.png>) |
| Voice room (real empty lobby) | [Cyberpunk before](</home/allegnd/PC/visual-before-cyberpunk-voice.png>), [OLED before](</home/allegnd/PC/visual-before-oled-voice.png>) | [Cyberpunk lobby](</home/allegnd/PC/visual-after-cyberpunk-voice.png>) | [OLED lobby](</home/allegnd/PC/visual-after-oled-voice.png>) |
| Appearance settings | [Cyberpunk before](</home/allegnd/PC/visual-before-cyberpunk-appearance.png>), [OLED before](</home/allegnd/PC/visual-before-oled-appearance.png>) | [Cyberpunk settings](</home/allegnd/PC/visual-after-cyberpunk-appearance.png>) | [OLED settings](</home/allegnd/PC/visual-after-oled-appearance.png>) |
| Public profile | [Profile before](</home/allegnd/PC/visual-before-cyberpunk-profile.png>) | [Cyberpunk public profile](</home/allegnd/PC/visual-after-cyberpunk-profile.png>) | [OLED public profile](</home/allegnd/PC/visual-after-oled-profile.png>) |
| Profile editor | [Functional editor before](</home/allegnd/PC/profile-studio-desktop-editor.png>) | [Profile Studio](</home/allegnd/PC/visual-after-cyberpunk-profile-studio.png>) | shared layout; OLED public capture above |

Lead visually inspected the current Cyberpunk/OLED chat, lobby, settings, public-profile and Studio pixels, plus375×812 editor at100% and150%. Found/fixed preview name colliding inline with avatar, accidental styling of preview label as a card, duplicate textarea focus outline, lingering hardcoded category colour, wrong sticky-mat variable and cramped control workspace. Independent reviewer inspected five initial Cyberpunk comparisons; final OLED/Aether/mobile pixel review belongs to Lead, not attributed to reviewer. Some first-iteration captures were stale relative to HMR/transition settlement and were recaptured.

## Verification

- Root strict TypeScript+i18n, lint, full application build: **PASS**.
- Complete web suite: **1720 tests /175 files PASS**. Complete server suite: **1535 tests /156 files PASS**. Logs outside repository: [typecheck](</home/allegnd/PC/visual-typecheck.log>), [lint](</home/allegnd/PC/visual-lint.log>), [build](</home/allegnd/PC/visual-build.log>), [web tests](</home/allegnd/PC/visual-web-tests.log>), [server tests](</home/allegnd/PC/visual-server-tests.log>). Final post-review rerun including the short-lobby/focus/high-scale-preview fixes completed with exit0 before the release commit.
- Native composer send appeared with real persisted message ID in owner and second independent Chromium context: **PASS**.
- Local theme selection does not mutate server Profile style or second user's Aether preference: **PASS**.
-375×812 normal pointer Halo selection, native Save and other-user public-profile refresh: **PASS**,0 horizontal overflow.150% physical-mobile Orbit click/save/other-user refresh: **PASS**,0 overflow; oversized preview correctly unpins. Draft styling reset changes only preview, server style unchanged; Cancel restores saved baseline: **PASS**.
- Measured height uses existing scale conversion; deterministic test covers live scale-change measurement/sticky admission and observer/listener cleanup. Category contrast token tests require4.5:1 and exact original-Aether reset.
- Forced-colors composer focus: solid2px system Highlight outline verified in real browser. System reduced-motion choice transition duration0.00001s. Aether original chat RGB19/19/26, no stale inline chat/category overrides,0 overflow: **PASS**. Real keyboard Tab/Enter selected Aurora with a visible solid2px Profile-preset outline, then Cancel restored the server baseline: **PASS**.
- Short desktop room window1440×300 and1440×400 plus150% UI: real Join target centre remains hit-test reachable through bounded scrolling: **PASS**. No media join claimed.
- Headless dev idle-chat sample89 frame intervals: median8.3ms,p958.4ms,max8.4ms;0 active animations. Limited diagnostic evidence, **not** production FPS, real GPU/mobile performance or Electron benchmark.

## Independent review and disposition

Reviewer `e3cd5fc8-2475-4371-beae-697737e3b0de` performed read-only static/diff and Cyberpunk-pixel review, no browser/server/suite actions. No P1; two P2 findings were resolved by Lead:

1. Forced-colors removed embedded textarea focus but lacked a system-colour parent outline. Added Highlight focus-within outline and runtime verified it.
2. Larger voice lobby could extend beyond short hidden-overflow shell. Added min-height0/bounded overflow/safe centring and verified actual300/400px and150% hit tests.

Reviewer also reread Profile authority/LWW/rebind SQL, verified reattach guards, HTTP/WS generation fencing and trim-ack draft preservation, plus deterministic specs; no unresolved significant finding in that static scope. Review was conditional before final short-layout fix; do not portray it as independent final runtime or final user visual acceptance. Nonblocking reduced-transparency fallback suggestion was implemented; remaining first-child selectors are bounded internal component markup, not user content. Presentation refinements are a documented extension, not a second editor/theme architecture.

## Remaining boundaries

**NOT RUN:** physical microphone/camera/native capture picker, two-device LiveKit, Electron and deployed two-peer HMAC delivery. Actual signed/federation/voice regression tests are not substitutes for those checks. Staging media-smoke runbook is prepared only; no staging or production deployment performed. This pass is delivered for review/user visual acceptance, not self-marked Plane Done.

Full matching AGPL source must be generated from the tested clean final commit using existing `scripts/package-voice-source.py --custom`, served at the configured local source URL and verified by HTTP hash. Final commit/source hash are recorded in external `visual-source-evidence.json` to avoid self-referential archive metadata. Full Profile+Visual build requires root Dockerfile, not the Interface-only overlay Dockerfile.custom.
