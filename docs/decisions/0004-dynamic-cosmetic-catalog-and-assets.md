# ADR 0004: Dynamic Cosmetic Catalog and Asset Storage

- **Status:** Accepted (DEV implementation in `feat/r1-shop`, rebased on `e31ab709`)
- **Date:** 2026-12-11
- **Context:** R1 Follow-up — decoupling cosmetic content and media assets from application source builds.

## Context

In the initial R1 implementation (`1cf51f84`), all 19 collections (95 visual items) and 8 join sounds were statically compiled into TypeScript (`packages/shared/src/cosmetics.ts`), CSS (`collectibles.css`, `collectiblesPremium.css`, `voiceFlair.css`), bundled frontend assets (`packages/web/src/assets/collectibles/`), and `public/sounds/`. Adding a single collection required editing multiple code files and rebuilding both Web/Docker and server bundles.

Additionally, `release/frost-desktop` (`e31ab709`) shipped migration `0038_contact_aliases.sql` in production after the initial dev shop branch used `0038_cosmetic_entitlements.sql`.

## Decision

1. **Rebase and Migration Sequencing:**
   - Rebase `feat/r1-shop` onto `release/frost-desktop` (`e31ab709`), keeping `0038_contact_aliases.sql` intact.
   - Renumber entitlements migration to `0039_cosmetic_entitlements.sql` with `IF NOT EXISTS` guards for smooth dev DB alignment.
   - Introduce `0040_cosmetic_catalog.sql` adding `cosmetic_assets`, `cosmetic_collections`, and `cosmetic_items`.

2. **Three-Layer Architecture:**
   - **Application Core (AGPL-3.0):** Shop storefront UI, Fitting Room, Inventory, Profile/Chat/Voice renderers, dynamic CSS custom-property injector, entitlement checks, and pack validation remain in core code.
   - **Content Catalog (SQLite):** `cosmetic_collections` and `cosmetic_items` hold stable `slot:id` keys, `scope` (`user` | `space`), `rarity`, `availability` (`free` | `soft_currency` | `entitlement_only` | `archived`), `prices_json`, localized metadata (`i18n_json`), palette tokens, validated `render_spec_json`, and license metadata (`license_kind`, `copyright`, `attribution`, `license_url`).
   - **Asset Storage (`CosmeticAssetStore`):** Abstracted behind a storage interface with `LocalCosmeticAssetStore` writing content-addressed (`SHA-256`) files to `<UPLOAD_DIR>/cosmetics/<sha256>.<ext>`.

3. **Storage Choice (`EXTEND` local storage vs RustFS/SeaweedFS):**
   - Current built-in visual assets total ~1.9 MiB and join sounds ~0.25 MiB on a single-node SQLite host (`platform`: ~72% RAM used, 84.6% root disk used).
   - Running an additional S3 daemon (RustFS or SeaweedFS) on the same host disk adds operational, memory, and backup complexity without redundancy benefits.
   - We therefore **EXTEND** the existing `uploadDir` sub-directory pattern (matching `emojis/` and `stickers/`, isolated from top-level `storageJanitor`) behind `CosmeticAssetStore` (`put`, `exists`, `stat`, `createReadStream`, `publicUrl`), leaving an unambiguous adapter seam for external S3 / R2 / CDN later via `COSMETIC_ASSET_BASE_URL` or an S3 store implementation.

4. **Security, Caching & Resilience:**
   - Dynamic cosmetic packs (`pack.json` + binary files) contain **zero executable code, JS, WASM, raw CSS, or raw SVG**.
   - Server import validates all images with `sharp` (`webp`/`png`, `<= 2 MiB`, `<= 2048x2048`, `<= 300` frames, `limitInputPixels: 16_777_216`) and audio with `OggS` magic header (`<= 256 KiB`).
   - Dynamic CSS variables are generated client-side only from schema-checked hex colours, bounded numbers, and verified `/api/shop/assets/<64hex>.<ext>` URLs.
   - `/api/shop/assets/:filename` serves `Cache-Control: public, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff`, `CSP: default-src 'none'`, Range support, and is allowlisted in `isStaticAssetRequest`.
   - `/api/shop/catalog` serves `ETag` + `304 Not Modified`; active Web & Electron clients hot-refresh via WebSocket `shop_catalog_updated` without reloading or dropping active voice calls.
   - Missing assets (`404`) fall back gracefully to collection palette gradients in UI cards/profiles and to `/sounds/user_join.ogg` in `AudioManager`.

5. **Migration & Licensing:**
   - Startup `seedBuiltinCosmeticCatalog()` idempotently seeds all 19 collections (95 visual items) and 8 join sounds (103 items total) as `is_builtin = 1`, `availability = 'free'`, `license_kind = 'agpl_bundled'`. Built-in items cannot be turned non-free by pack imports.
   - Existing `users.cosmetics` item keys and equipped appearances remain untouched; `shared/src/cosmetics.ts` validates safe ID syntax (`^[a-z0-9][a-z0-9_-]{0,63}$`) while the server enforces DB catalog presence and ownership on local writes (`PATCH /api/users/@me`, `POST /api/shop/claim`).
   - AGPL-3.0 obligations, `LICENSE`, `LICENSE-COMMERCIAL.md`, `NOTICE`, Git history, and `sourceCodeUrl` remain unchanged. New externally authored artwork is distributed separately as `independent_pack` with explicit `LICENSE.txt` and attribution metadata rather than bundled inside the AGPL repository.
