# Косметические пакеты Shwift Store (`pack.json`)

> См. также [ADR 0003](../decisions/0003-store-and-entitlements.md) и [ADR 0004](../decisions/0004-dynamic-cosmetic-catalog-and-assets.md).

Система косметики разделена на три слоя:
1. **Application Core** (`AGPL-3.0`): код витрины, примерочной, инвентаря, профиль/чат/войс-рендерера, проверки прав и импорта пакетов.
2. **Content Catalog** (SQLite: `cosmetic_collections`, `cosmetic_items`): динамически обновляемые метаданные коллекций и предметов, раздаваемые через `GET /api/shop/catalog?scope=user|space` с `ETag` и WS-уведомлением `shop_catalog_updated`.
3. **Asset Storage** (`CosmeticAssetStore` → `LocalCosmeticAssetStore` в `<UPLOAD_DIR>/cosmetics/<sha256>.<ext>`): контент-адресованные медиафайлы без исполняемого кода, раздаваемые по `GET /api/shop/assets/:sha256.:ext` с `Cache-Control: public, max-age=31536000, immutable`.

При появлении внешнего CDN или S3-совместимого хранилища (RustFS, SeaweedFS, R2) достаточно подключить реализацию `CosmeticAssetStore` и при необходимости задать `COSMETIC_ASSET_BASE_URL` (чистый origin без пути/параметров, например `https://cdn.example.com`).

---

## 1. Структура папки пакета

```text
my-new-pack/
├── pack.json
├── LICENSE.txt            # обязателен для independent_pack (вне AGPL-репозитория)
└── assets/
    ├── hero.webp
    ├── avatar-ring.webp   # может быть animated WebP
    ├── frame-border.png
    ├── profile-bg.webp
    └── join.ogg
```

## 2. Лицензирование материалов

В `pack.json` обязательно задаётся объект `license`:

| `license.kind` | Назначение | Требования |
|---|---|---|
| `agpl_bundled` | Встроенные 19 коллекций и 8 звуков из репозитория | Всегда `free`; встраиваются при старте `seedBuiltinCosmeticCatalog()`. Переводить их в платные запрещено; этот вид лицензии зарезервирован для встроенного каталога и отклоняется при импорте пакетов. |
| `open_third_party` | Открытые сторонние материалы (например CC0, CC-BY, SIL OFL) | Обязательно хотя бы одно непустое поле: `copyright`, `attribution` или `licenseUrl` (HTTP/HTTPS). |
| `independent_pack` | Новые авторские/коммерческие коллекции вне AGPL-репозитория | Обязательны `copyright` или `attribution` **и** `licenseUrl` или `licenseNote` (`note`). Хранятся отдельно от открытого кода. |

> **Запрещено** помещать исполняемый код, JS, WASM, произвольный CSS или SVG внутри динамических пакетов.

## 3. Требования к медиафайлам

- **Изображения и анимации (`heroAsset`, `assetFile`, `smallAssetFile`, `previewFile`):**
  - только **`WebP`** (включая animated WebP) или **`PNG`** (проверяются magic bytes + полное декодирование `sharp`);
  - размер файла: **≤ 2 MiB** (`2 097 152` байт);
  - разрешение: **≤ 2048 × 2048 px**, кадров **≤ 300**, суммарно пикселей **≤ 16 777 216**;
  - `SVG`, `GIF`, `HTML`, скрипты — строго отклоняются (`400 cosmetic_pack_invalid`).
- **Звуки входа (`audioFile`):**
  - только **`OGG (Vorbis / Opus)`** (проверка структуры страниц `OggS` и заголовка кодека);
  - размер файла: **≤ 256 KiB** (`262 144` байт);
  - отдаются с поддержкой HTTP `Range` (`206 Partial Content`).
- **Суммарный размер ассетов одного пакета:** **≤ 12 MiB** (через HTTP `POST /api/admin/shop/packs` — тело до `18 MiB`).
- **Пути в манифесте:** только относительные пути внутри папки пакета без `..`, симлинков и лишних неиспользуемых файлов в `assets` (все файлы из `assets` должны быть привязаны к коллекциям/предметам; уже загруженный ассет можно переиспользовать по его 64-символьному `sha256` через `*Sha256`).

## 4. Формат `pack.json` (`formatVersion: 1`)

```json
{
  "formatVersion": 1,
  "license": {
    "kind": "independent_pack",
    "copyright": "Copyright (c) 2026 Studio Name",
    "attribution": "Art by Studio Name",
    "licenseUrl": "https://example.com/licenses/custom-pack"
  },
  "collections": [
    {
      "theme": "starlight-vault",
      "title": "STARLIGHT VAULT",
      "scope": "user",
      "rarity": "collector",
      "availability": "free",
      "prices": [],
      "summary": "Звёздная коллекция профиля.",
      "i18n": {
        "ru": { "title": "ЗВЁЗДНЫЙ СВОД", "summary": "Звёздная коллекция профиля." }
      },
      "palette": {
        "accent": "#9be7ff",
        "gradientFrom": "#11162b",
        "gradientTo": "#2f3d68",
        "voiceRgb": "155 231 255"
      },
      "heroAsset": "assets/hero.webp"
    }
  ],
  "items": [
    {
      "slot": "avatar",
      "id": "starlight-halo",
      "collectionTheme": "starlight-vault",
      "title": "Starlight Halo",
      "scope": "user",
      "rarity": "collector",
      "availability": "free",
      "prices": [],
      "i18n": { "ru": { "title": "Звёздный нимб" } },
      "renderSpec": {
        "assetFile": "assets/avatar-ring.webp",
        "smallAssetFile": "assets/avatar-ring.webp",
        "glowHex": "#9be7ff",
        "ornamentInset": "-28%",
        "ornamentInsetSmall": "-22%",
        "ornamentFit": 0.88
      }
    },
    {
      "slot": "sound",
      "id": "starlight-chime",
      "title": "Starlight Chime",
      "scope": "user",
      "rarity": "standard",
      "availability": "free",
      "i18n": { "ru": { "title": "Звёздный перезвон" } },
      "renderSpec": {
        "audioFile": "assets/join.ogg"
      }
    }
  ]
}
```

### Допустимые значения и границы токенов

- **`theme`, `id`:** `/^[a-z0-9][a-z0-9_-]{0,63}$/` (латиница, цифры, `-`, `_`; встроенные 19 тем и 103 предмета зарезервированы и не могут переопределяться).
- **`slot`:** `'avatar' | 'effect' | 'frame' | 'plate' | 'name' | 'sound'`.
- **`scope`:** `'user'` (личная косметика) или `'space'` (оформление сообщества для будущих этапов; витрина R1 запрашивает `scope=user`).
- **`rarity`:** `'standard' | 'rare' | 'epic' | 'collector' | 'legendary'`.
- **`availability`:** `'free' | 'soft_currency' | 'entitlement_only' | 'archived'`.
  - Предмет считается архивным, если `availability = 'archived'` у него самого **или у его коллекции**. Он исчезает из активной витрины и не выдаётся при claim (отдельно или в составе коллекции) либо при автоматическом начислении за экипировку. Действующие владельцы могут экипировать его по-прежнему. Клиент получает метаданные и `renderSpec` через `archivedItems`/`archivedCollections`, которые учитываются в `version` и `updatedAt` каталога. При восстановлении коллекции предметы возвращаются с их собственным значением `availability`.
- **`prices`:** массив `{ "currency": "<slug>", "amount": <int >= 0> }` (в R1 без платёжного шлюза используйте `[]` и `free` либо `entitlement_only`).
- **`palette`:** `accent`, `gradientFrom`, `gradientTo` — strict `#rrggbb`; `voiceRgb` — `"R G B"` (`0..255`).
- **`renderSpec`:**
  - Ассеты: `assetFile` / `assetSha256`, `smallAssetFile` / `smallAssetSha256`, `previewFile` / `previewSha256`, `audioFile` / `audioSha256`.
  - Режимы: `backdropMode` (`'standard' | 'full_card'`), `effectMode` (`'overlay' | 'particles'`), `driftDirection` (`'normal' | 'reverse'`).
  - Цвета (`#rrggbb`): `glowHex`, `accentHex`, `nameColorHex`, `nameGradientStops` (от 2 до 16 hex-цветов).
  - Типографика ника: `nameAnimated` (`boolean`), `nameMonoFont` (`boolean`).
  - Числа и проценты: `ornamentInset`, `ornamentInsetSmall` (`/^-?\d+(?:\.\d+)?%$/`), `ornamentFit` (`0.5..1.2`), `borderSlice` (`8..512`), `borderWidthPx` (`4..80`), `driftSeconds` (`5..180`).

## 5. Импорт, проверка и откат

### Вариант A: CLI напрямую на сервере (из директории с пакетом)
```bash
pnpm --filter @backspace/server catalog:import /path/to/my-new-pack
```
Внутри собранного Docker-контейнера (без пересборки образа):
```bash
docker exec <container> node --import tsx/esm packages/server/src/scripts/import-cosmetic-pack.ts /tmp/my-new-pack
```
Скрипт валидирует манифест и медиафайлы целиком перед транзакцией, записывает ассеты по SHA-256 и печатает `{ version, collections, items, assets }`. При ошибке публикации локальный импорт откатывает изменения в БД и удаляет лишь созданные этой попыткой физические файлы, на которые нет опубликованной записи в каталоге; ранее существовавшие пути и общие ассеты сохраняются.

### Вариант B: Admin API с живым обновлением открытых клиентов
`POST /api/admin/shop/packs` (требует JWT администратора):
```json
{
  "manifest": { "...": "содержимое pack.json" },
  "assets": {
    "assets/hero.webp": "<base64>",
    "assets/avatar-ring.webp": "<base64>"
  }
}
```
После успешного импорта сервер рассылает всем подключённым Web/Electron-клиентам WS-событие `shop_catalog_updated`, и клиенты подтягивают новый каталог без перезагрузки страницы и без обрыва активного голоса.

### Проверка
1. `GET /api/shop/catalog?scope=user` — возвращает `version`, новый список `collections` и `items`, заголовки `ETag` и `Cache-Control` (поддерживается `If-None-Match` → `304 Not Modified`).
2. `GET /api/shop/assets/<sha256>.<ext>` — возвращает `200` с `Cache-Control: public, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff` и sandboxed `Content-Security-Policy: default-src 'none'; img-src 'self'; media-src 'self'`.
3. При недоступности внешнего ассета (`404`) витрина и профиль откатываются на градиент палитры коллекции, а `AudioManager` — на стандартный `/sounds/user_join.ogg`.

### Откат коллекции
- Безопасный продуктовый откат: повторный импорт пакета с `availability: "archived"` для коллекции и/или её предметов. Они исчезнут из витрины `/shop`, но уже экипированные профили и история выдач не сломаются.
- При откате образа сервера назад на предыдущий релиз таблица `users.cosmetics` остаётся совместимой: старые клиенты безопасно игнорируют неизвестные ID, а 19 встроенных коллекций работают как раньше.
