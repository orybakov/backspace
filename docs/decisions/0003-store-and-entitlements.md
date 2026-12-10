# ADR 0003: Store, Unified Cosmetics Catalog, and Entitlements

| | |
|---|---|
| Status | Accepted |
| Date | 2026-12-10 |
| Issue | Plane `BSP-18` (R1 Store & Inventory: `BSP-40..44`) |

## Summary

All cosmetic items (19 collections × 5 visual slots = 95 items, plus 8 voice join sounds) derive from one shared catalog in `@backspace/shared` (`COSMETIC_COLLECTIONS` and `JOIN_SOUNDS`) addressed by canonical keys `<slot>:<id>` and `sound:<id>`. Ownership is persisted in a dedicated `cosmetic_entitlements` SQLite table (`0038_cosmetic_entitlements.sql`), while `users.cosmetics` and the S2S federation `profile_update` wire format remain completely unchanged so existing accounts, legacy equipment, card styling, and federated peers keep working without loss.

## Context

Prior to R1, cosmetics were browsed inside `UserSettingsModal` (`CollectiblesPanel`) and persisted solely as equipped IDs in `users.cosmetics`. The server verified that an equipped ID existed in the catalog (`isCosmetics`), but did not track ownership (`entitlements`), making it impossible to separate free catalog items, granted/earned unlocks, and equipped items ahead of Founders Beta (R2) and Earn Economy (R3).

Constraints:
- All 19 existing collections (including the 7 `premium: true` collector series) and 8 join sounds remain free in R1; no wallet, currency, or payment flow is introduced.
- `users.cosmetics` JSON structure, free card styling (`cardFrom`, `cardTo`, `font`, `nameFx`), custom avatars/banners, `tag`, `games`/`gameApps`, and `readCosmetics()` federation tolerance must stay intact.
- Upgrading from `0037_auto_collect_games` (on top of `forkMigrations` `0032`/`0033`) must preserve all existing users and their equipped items.

## Decision

1. **Unified catalog in `@backspace/shared` (`packages/shared/src/cosmetics.ts`):**
   - Keep `COSMETIC_COLLECTIONS`, `NEON_REVENANT`, `COSMETIC_SLOTS`, `JOIN_SOUNDS`, `readCosmetics`, `mergeCosmetics`, `encodeCosmetics` unchanged in behavior.
   - Define `CatalogSlot = CosmeticSlot | 'sound'`, `CosmeticItemKey = \`${CatalogSlot}:${string}\``, `CatalogAvailability = 'free' | 'entitlement_only'`, and `CatalogTier = 'collector' | 'standard'`.
   - Derive `COSMETIC_CATALOG_ITEMS`, `COSMETIC_CATALOG_BY_KEY`, and `COSMETIC_CATALOG_COLLECTIONS` directly from `COSMETIC_COLLECTIONS` and `JOIN_SOUNDS` so no second registry of incompatible IDs can exist.
   - All existing 95 visual items and 8 join sounds have `availability: 'free'`. `premium: true` maps to `tier: 'collector'` as a visual label only.
   - Provide `unownedRestrictedItems(cosmetics, ownedKeys, availabilityOverride?)` so server validation and tests share one enforcement rule.

2. **Persistence (`packages/server/src/db/schema.ts` & `0038_cosmetic_entitlements.sql`):**
   - Table `cosmetic_entitlements`:
     - `id TEXT PRIMARY KEY NOT NULL`
     - `subject_type TEXT NOT NULL DEFAULT 'user'`
     - `subject_id TEXT NOT NULL`
     - `item_key TEXT NOT NULL`
     - `source TEXT NOT NULL` (`'free_claim' | 'legacy_equipped' | 'grant'`)
     - `granted_at INTEGER NOT NULL`
     - `revoked_at INTEGER`
   - Indexes:
     - `CREATE UNIQUE INDEX cosmetic_entitlements_active_idx ON cosmetic_entitlements (subject_type, subject_id, item_key) WHERE revoked_at IS NULL;`
     - `CREATE INDEX cosmetic_entitlements_subject_idx ON cosmetic_entitlements (subject_type, subject_id);`
   - `tombstoneUser` (`packages/server/src/utils/userDeletion.ts`) deletes `cosmetic_entitlements` rows where `subject_type = 'user'` and `subject_id = uid`.

3. **API & Enforcement (`packages/server/src/routes/shop.ts`, `utils/shopEntitlements.ts`, `routes/users.ts`):**
   - `GET /api/shop/inventory` (authenticated): lazily and idempotently backfills `'legacy_equipped'` rows for any valid free items already stored in `users.cosmetics`, then returns `{ claimedItemKeys, grants }`.
   - `POST /api/shop/claim` (authenticated): accepts `{ itemKey }` or `{ collectionTheme }`. Rejects non-free items with `403 cosmetic_claim_not_free`, unknown items with `400 validation_failed`, and non-orphaned replicated users with `403 profile_managed_by_home`. Inserts missing active entitlements atomically (`source = 'free_claim'`); repeated calls are idempotent and return `200`.
   - `PATCH /api/users/@me`: after `mergeCosmetics(...)`, validates every equipped visual slot and `sound` against `availability` and active `cosmetic_entitlements`. Unowned `'entitlement_only'` items fail with `403 cosmetic_not_owned`. Valid `'free'` items are allowed even from older clients and lazily recorded as `'free_claim'` in `cosmetic_entitlements`.

4. **Federation & Backwards Compatibility:**
   - `readCosmetics()` does not consult `cosmetic_entitlements` and continues to accept any valid catalog item from federated peers.
   - `users.cosmetics` continues to store bare slot IDs (e.g. `frame: "observatory"`), keeping older clients and peers compatible.

## Alternatives considered

- **Storing ownership inside `users.cosmetics` JSON:** rejected because JSON blobs cannot enforce atomic uniqueness, grant/revoke history, or future Space-scoped entitlements (`subject_type = 'space'`).
- **Backfilling all 103 free items into every user row during SQL migration:** rejected because it creates unnecessary rows for inactive accounts and hides the distinction between explicitly claimed items in the Shop and unvisited catalog entries.

## Consequences

- Adding future R2/R3 exclusive cosmetics only requires marking their catalog entry `availability: 'entitlement_only'` and issuing `grant` entitlements server-side.
- Any new user-owned entitlement deletion or reset path must clean up `cosmetic_entitlements` for `subject_type = 'user'`.
