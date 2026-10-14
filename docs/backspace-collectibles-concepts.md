# Backspace Collectibles — audit, visual concepts and approval gate

Дата: 2026-10-14, Europe/Moscow. Статус: **CONCEPT / REVIEW**, не реализация и не пользовательская приёмка.

Изолированная ветка `feature/backspace-collectibles-concepts`, исходный Visual Fidelity checkpoint `82dd26518acba43ba5ea5bb87b90d271a5124fba`. Исходный worktree и production `voice.shwift.ru` не изменяются. В этом этапе нет React-компонентов Collectibles, миграций, dependency/lockfile изменений или сохранённых косметических данных.

## 1. Обязательная граница

Сначала аудит → три конкретных визуальных направления → явное согласование → **только один** полный NEON REVENANT vertical slice → его визуальная/runtime приёмка → решение об остальных коллекциях. VOID SOVEREIGN и SAKURA.EXE сейчас не являются очередью реализации.

Free Nitro Experience — пять независимых слотов, а не очередной набор `border` presets. Никаких платежей, валют, подписок, донатов, цен, корзин, владения, разблокировок, rarity/FOMO или runtime plugin marketplace.

## 2. Официальный Discord reference audit

Исследованы восемь официальных источников, 28 media: статичные изображения, sampled GIF кадры и 8.87 s Nitro video. HTML Help Center возвращал 403; полный текст доступен через официальный публичный Help Center API. Документированные свойства и наблюдения отделены от предположений о runtime.

| Система | Наблюдение | Что берём, что не копируем |
|---|---|---|
| [Avatar Decorations](<https://support.discord.com/hc/en-us/articles/13410113109911-Avatar-Decorations-FAQ>) | Прозрачная графика выходит за круг: предметы, уши, электричество; preview разных размеров и status dot | Собственные rear/front layers, малая silhouette, protected status. Не копируем Discord artwork |
| [Profile Effects](<https://support.discord.com/hc/ru/articles/17828465914263>) | Сцена на всей карточке; фазы могут пересекать текст и действия | Открытие профиля запускает сцену; у Backspace текст и actions защищены |
| [Nameplates](<https://support.discord.com/hc/en-us/articles/30408457944215-Nameplates-FAQ>) | Горизонтальный фон реальной member/DM строки; artwork справа, fade слева | Это фон строки, не стиль букв. Не переносим commerce/platform ограничения |
| [Profile Frames](<https://support.discord.com/hc/en-us/articles/40775065582615-Profile-Frames-FAQ>) | Периметр всей высокой/короткой карточки, top/bottom ornament | Адаптивные углы и края отдельно от avatar и effect. Не просто border |
| [Display Name Styles](<https://support.discord.com/hc/en-us/articles/33833879643927-Discord-Display-Name-Styles-FAQ>) | Font/effect/color отдельно; role precedence; mobile static; glyph fallback | Solid, Gradient, Neon Glow, Chromatic, Holographic, Glitch; кириллица, meaningful static; не копируем proprietary font |
| [Per-server Profiles](<https://support.discord.com/hc/en-us/articles/4409388345495-Per-Server-Profiles>) | Override выбранного контекста с main-profile fallback | Только future research; существующий nickname не равен полному per-Space profile |
| [Shop](<https://support.discord.com/hc/en-us/articles/17162747936663-Shop-FAQ>) | Type-appropriate previews, search/type/color/theme filters, contextual try-on | Бесплатная галерея; никаких покупок/ownership/Orbs/gifts |
| [Nitro](<https://discord.com/nitro>) | Маркетинговый ролик сочетает avatar/banner/name/frame/effects | Связный набор с сильной сценой; marketing autoplay не доказательство app lifecycle |

Не доказаны универсальные intro→loop, restart-on-hover, FPS, callbacks, hit-testing и animation всех frame items. Nameplates mobile editing описан противоречиво в разных официальных UI поколениях. Не выдаём эти детали за проверенный Discord runtime.

Полный provenance, exact media/API URLs, хеши и frame samples: [evidence summary](</home/allegnd/PC/collectibles-reference/evidence-summary.md>), [download evidence](</home/allegnd/PC/collectibles-reference/downloaded-evidence.json>). Discord media — только reference, **не включены в concept pack / product assets**.

## 3. Аудит Backspace: факты и границы

- [Profile codec](</home/allegnd/PC/backspace-custom/packages/shared/src/profileStyle.ts>) — exact six-key version 1, maximum 512 serialized characters, unknown key/version rejected, default stored as SQL NULL. **Нельзя добавить Collectibles slots или version 2 непосредственно внутрь этого payload:** старые peers могут отвергнуть целый profile update.
- [Authenticated PATCH](</home/allegnd/PC/backspace-custom/packages/server/src/routes/users.ts#L217-L247>) — validation до writes/media, durable home authority, monotonic `profileUpdatedAt`; уже есть local `user_updated` и S2S relay. Reuse, а не новый save service.
- [Federation attribution](</home/allegnd/PC/backspace-custom/packages/server/src/routes/federation/profile.ts#L212-L260>) — authenticated source domain = home domain, canonical `(homeUserId, homeInstance)`, detached replicas защищены.
- [Post-async SQL guard](</home/allegnd/PC/backspace-custom/packages/server/src/routes/federation/profile.ts#L301-L339>) — newer timestamp/reset и rebind/delete guard после downloads. Не ослаблять при additive extension.
- [Canonical client lookup](</home/allegnd/PC/backspace-custom/packages/web/src/utils/userViewLookup.ts>) и [client federation spec](</home/allegnd/PC/backspace-custom/docs/systems/client-federation.md#L3-L17>) — одна canonical view/subscription, origin-aware routing. Оmitted field ≠ explicit null; stale HTTP не должен побеждать WS reset.
- [Motion preference](</home/allegnd/PC/backspace-custom/packages/web/src/hooks/useMotionPreference.ts>) объединяет local animations switch и live OS reduced-motion. Viewer policy локальна; public equipment сохраняется на сервере. Не сбрасывать voice/navigation animations вместе с декоративными scene tracks.
- [Avatar](</home/allegnd/PC/backspace-custom/packages/web/src/components/ui/Avatar.tsx>) имеет presence masks/dot и existing frame. [ProfileAvatar](</home/allegnd/PC/backspace-custom/packages/web/src/components/ui/ProfileAvatar.tsx>) — отдельный click wrapper; сохранить, иначе собственный popout может reanchor.
- [Full profile](</home/allegnd/PC/backspace-custom/packages/web/src/components/modals/UserProfileModal.tsx>) — max 512 px, banner 100 px, avatar 96 px + 4 px ring, viewport-height constraint. Высота карточки зависит от содержания: 558 px — **выбранный concept fixture**, не hardcoded runtime height.
- [Popout](</home/allegnd/PC/backspace-custom/packages/web/src/components/ui/UserProfilePopout.tsx#L144-L171>) — 340 px, avatar 80 px + ring; measured positioning. Frame должен адаптироваться, не stretch всей SVG-картинки.
- [Members](</home/allegnd/PC/backspace-custom/packages/web/src/components/layout/MemberSidebar.tsx>) — sidebar 240 px, avatar 32 px, роль/владелец, domain/activity/offline priority. Nameplate не меняет identity/presence/permissions. [DM row](</home/allegnd/PC/backspace-custom/packages/web/src/components/layout/DmMemberRow.tsx>) имеет touch/context/kebab hit zones.
- [Account crop handlers](</home/allegnd/PC/backspace-custom/packages/web/src/components/modals/settingsPanels/AccountPanel.tsx#L181-L238>) и [canvas export](</home/allegnd/PC/backspace-custom/packages/web/src/utils/cropImage.ts#L23-L85>) статичны. [Server Sharp resize](</home/allegnd/PC/backspace-custom/packages/server/src/utils/thumbnail.ts#L12-L33>) умеет animated input, но это **не end-to-end animated avatar/banner support**. Discord 8/10 MB limits не приписываются Backspace.
- [Aether Drift spec](</home/allegnd/PC/backspace-custom/docs/systems/design-system.md#L14-L69>): спокойная оболочка, matte/glass tiers, locale fonts, local theme vs public profile. Драматичность ограничена косметической сценой, не распространяется на весь интерфейс. В Web нет Motion/Lottie/GSAP dependency; ничего не установлено.

## 4. Конкретные визуальные направления

[Portable review HTML](</home/allegnd/PC/collectibles-concepts/backspace-collectibles-review.html>) содержит **10 boards**: по три на направление и дополнительную NEON try-on detail. Для каждого: full-profile set, разбор rear/front avatar, 32/40/80/96 px presentation, 240 px member-list context, free gallery, Profile Studio selection/preview. Галерея/Studio/detail положены на **реальный сохранённый Backspace chat screenshot**, не новый unrelated app shell.

Это самостоятельные **статичные visual mockups**, не React-прототип, не runtime screenshots новой функции. Публичный profile/member-list content реконструирован по существующим габаритам/DOM исходников. Controls показывают предполагаемый flow и ничего не сохраняют. Не заявляется реальное применение в списке участников или живой preview приложения.

| Коллекция | Avatar | Effect | Frame | Row background | Name style |
|---|---|---|---|---|---|
| NEON REVENANT | Spectral Crown: сегментированный хром, rear electrical traces, front crown/mandible | Neon Storm: skyline, electrical burst, edge current → quiet idle | Revenant Chassis: металлические corner housings, circuit rails, top/bottom motifs | Ghostline: город справа, fade под identity | Chromatic |
| VOID SOVEREIGN | Astral Diadem: obsidian crystal facets, rear orbital track | Void Portal: lens/accretion scene, constellation dust | Observatory: bowed corners, astronomical markers | Event Horizon: аккреционный диск справа | Holographic |
| SAKURA.EXE | Circuit Blossom: rear branches, layered flowers, paper shard | Sakura Rain: moon/branches, controlled petal corridor | Lacquer Garden: ветви и corner blossoms | Petal Stream: botanical scene справа | Gradient |

Векторная графика нарисована специально для этих концептов. Это art direction candidate, не финальные animation-ready asset packs. Artработка должна довести NEON до принятого качества, а не автоматически тиражировать эти статичные mock SVG в runtime.

### Реальные размеры и safe zones

Full card 512 max; popout 340; preview 372 logical; member sidebar 240 с row 216; list avatars 32, message 40, popout 80, full 96. Full-avatar decoration envelope 1.5× avatar, малые варианты — отдельная упрощённая графика. Layout не увеличивает row height ради sparks.

Face center и status dot защищены; имя/handle/status/bio/actions выше scene layer. У frame отдельная control-safe mask: CTA и close не перекрываются даже декоративной графикой. Runtime mask следует measured layout, а не concept constants. Decoration `pointer-events:none`, aria-hidden; исходные focus/hit targets принадлежат UI.

Mobile proposal: 375×812, card width `viewport−32` (343), compact avatar 80/envelope120, уменьшенная scene amplitude, card body scroll с доступными actions. Не масштабировать весь desktop UI до нечитаемых 8 px букв. На коротком экране decoration clip не меняет popout positioning. Эти mobile layouts ещё **NOT RUN** в Collectibles runtime.

## 5. Предлагаемая архитектура — не schema change

После visual approval рекомендуется **отдельное bounded optional public cosmetics payload**, сохраняя старый `profileStyle` v1 неизменным. Точное название поля/колонки и migration — следующая ADR/implementation стадия, не утверждённая текущей записью.

- Payload выбирает catalog IDs пяти независимых типов + constrained name-style metadata. Никаких arbitrary CSS/SVG/HTML/JS, remote script URLs или asset URLs в пользовательской конфигурации.
- App-owned typed catalog: stable ID/type/collection, localization keys, trusted original rear/front/scene/perimeter layers, immutable asset versions/hashes, poster, simplified variant, safe zones, timing/resource metadata. Пользователь не владеет/покупает предмет; всё доступно сразу.
- Local authenticated write: strict known type/ID compatibility/size validation before effects; atomic apply set, independent item replacement/removal, reset only cosmetics. Existing uploaded avatar/banner/bio/Interface settings preserve.
- Federation: additive field through User sanitization, lookup/snapshot/update/reattach and WS canonical cache; authenticated home authority; monotonic/LWW/rebind invariants preserve. Omitted preserves, explicit null clears. Unknown catalog IDs from a newer peer render a safe fallback without executing remote content; bounded transport validation must not discard unrelated profile fields.
- Old peer that ignores an optional field cannot display it. Mixed-version compatibility must be explicitly tested/capability-documented, **not promised as full visual parity**. No v2 payload sent inside strict old v1 codec.
- All existing consumers (messages/member/DM/profile/modal/preview) use shared presentation resolution, no divergent local cache. Space role colors and federation badges remain authoritative. Cyrillic retains semantic text and existing font fallback; style never changes actual name/username.
- Picked preview and public rendering share the same asset renderer after approval. Interface theme and viewer motion/effects preference stay local; chosen equipment is public/account-saved.

### Animation format decision proposal

**Original trusted SVG + static WebP/PNG posters + app-owned CSS/WAAPI transforms/opacity** is the first-slice recommendation, without new dependencies. Textured original layers may be raster, but user uploads are not executable animation definitions. No all-card canvas/WebGL engine for one profile; no GIF as primary lifecycle-controlled format. No per-frame animated blur/filter/glow geometry or giant backdrop-filter surfaces.

MDN documents [Animation.pause](<https://developer.mozilla.org/en-US/docs/Web/API/Animation/pause>) and [Intersection Observer](<https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API>). Use visibility/background state to stop decorative work, not timers per row. Browser capability/reduced-motion/performance still requires runtime verification; docs are not a hardware PASS.

### Proposed NEON choreography and budgets (targets, not measurements)

- Immediate poster. Content/action available at t=0; intro never gates rendering/focus.
- 180 ms charge → controlled discharge to 1200 ms → low-amplitude ~8 s idle. No continuous glitch/flicker on name, no sound, no replay on every WS update.
- Avatar: rear spark impulse + subtle front reflection, once on explicit hover/focus/replay; small list avatars static by default.
- Profile: at most one full active scene (public or selected preview), ≤8 moving elements desktop / ≤4 mobile. Gallery grid uses posters. At most two row hover animations concurrently, with a common budget and cleanup.
- Reduced-motion or local animations off → meaningful static poster immediately, zero decorative running tracks. Viewer effects-off additionally suppresses scenic overlays but keeps account selection and text readable. Background/offscreen unmount/pause/cancel restores poster, no queued intro burst when returning.
- Preliminary compressed original NEON set asset target ≤350 KB; lazy-load scene only on opening, no peer artwork downloads. These are target budgets; actual sizes, paint cost, memory and device frames measured in implementation.

## 6. Бесплатный UX / acceptance flow

Gallery categories: avatar/effects/frames/nameplates/name styles/collections. Search + type/theme/color filters; posters type-appropriate. Select item → contextual try-on with profile/card/list; **Применить** writes that item. Select collection → same preview with five independent selections → **Применить комплект**, one atomic save. Selected state visible; each slot can be removed independently. Profile Studio keeps existing base controls, live preview (only once implemented), Save/Cancel/Reset semantics and upload draft protection.

NEON detail board explicitly shows apply/cancel, but currently has no persistence. Default/reset never changes password/avatar upload/messages/calls or device theme.

## 7. Только следующий разрешённый NEON vertical slice

1. После visual approval finalize original NEON full + small + poster assets and actual choreography; no VOID/SAKURA production assets.
2. Additive bounded persistence contract + migrations + canonical federation propagation, tests before writes.
3. Five render slots, existing Account/Profile Studio and free catalog/try-on; independent apply/reset without new caches/routers.
4. Two real local A/B users: A applies set, B sees public scene, B member/DM rows, reload + subsequent live reset/update; uploads and device theme survive.
5. Motion lifecycle/reduced-motion/animation-off/viewer effects-off, Cyrillic/long names, keyboard/focus/control hit-tests, forced colors, mobile375×812, 150% scale, short viewport and missing/unknown assets.
6. **Short genuine animation recording** from the running Backspace app (not this HTML, not generated video) showing apply by A and opening by B; intro→idle + reduced-motion fallback comparison.
7. Performance in an actual channel with 6/12/24 equipped users, idle/scroll/hover/profile-open, baseline comparison for paint/long tasks/frame times/memory/network. Report device/browser/viewport/observed limits; headless traces are diagnostics, not physical-device proof.
8. Root types/i18n/lint/build + web/server suites, auth/message and relevant call/LiveKit smoke. Physical media/Electron and deployed two-peer HMAC are NOT RUN unless actually exercised; previous baseline passes do not become Collectibles passes.
9. Update structural subsystem docs only when contract/schema/API/WS/federation/design/i18n actually changes. Review, not author Done.

## 8. Additional Nitro-like capabilities — research later, not implementation now

| Capability | Existing clue | Deferred work |
|---|---|---|
| Animated avatars/banners | Sharp animated input, but client canvas crop flattens | Decode/crop/poster/duration/frame limits, mobile/offscreen policy, federation replication/security |
| Per-Space profiles | `space_members.nickname` | Canonical contextual identity/overrides/fallback, permissions and origin storage, global profile unaffected |
| Emoji/stickers/reactions | Existing emoji-mart/reaction/federated messaging | Custom assets/namespaces/ACL/size limits and mixed-version relay, no unlock mechanism |
| Entrance sounds/soundboard | Existing system sounds + LiveKit | Opt-in audience and rate/abuse control, moderation, device audio, not arbitrary auto-play |
| Icons/badges/video backgrounds | Existing identities/roles and media stack | Decorative vs authoritative badge separation, upload/decode/performance/privacy limits |

## 9. Evidence / status

**PASS (concept scope only):** source baseline/isolated branch verified; Python standalone render build; 10 local HTML boards rendered; SVG IDs unique in each board and combined deck; no external assets/requests; full card512×558 and preview372 measured; no Save/style-choice overlap. Initial panel caption/avatar collision and sticky footer overlap were found in pixel review and corrected. Control overlap subsequently found and addressed with a SVG safe-control mask.

**PARTIAL:** official sources contain different UI generations; concept typography/materials and original art are approval candidates, not accepted final assets; no current native Backspace member sidebar capture reused (it is reconstructed at source-verified dimensions).

**NOT RUN:** Collectibles React/runtime, live preview, database/save/reload, federation mixed-version, real animation, recording, channel performance, mobile/Electron/physical voice/LiveKit regression. No runtime component/schema exists yet by design.

**WAITING FOR VISUAL APPROVAL:** agree/revise NEON direction and proposed free gallery/Studio flow before application work. This gate is a required user decision, not a technical failure and not a Done claim.
