CREATE TABLE IF NOT EXISTS `cosmetic_assets` (
	`sha256` text PRIMARY KEY NOT NULL,
	`ext` text NOT NULL,
	`kind` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`width` integer,
	`height` integer,
	`frames` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `cosmetic_collections` (
	`theme` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`scope` text DEFAULT 'user' NOT NULL,
	`rarity` text DEFAULT 'standard' NOT NULL,
	`availability` text DEFAULT 'free' NOT NULL,
	`prices_json` text DEFAULT '[]' NOT NULL,
	`summary` text,
	`i18n_json` text DEFAULT '{}' NOT NULL,
	`palette_json` text,
	`hero_asset_url` text,
	`render_spec_json` text DEFAULT '{}' NOT NULL,
	`license_kind` text NOT NULL,
	`copyright` text,
	`attribution` text,
	`license_url` text,
	`is_builtin` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `cosmetic_items` (
	`key` text PRIMARY KEY NOT NULL,
	`slot` text NOT NULL,
	`id` text NOT NULL,
	`collection_theme` text,
	`title` text,
	`scope` text DEFAULT 'user' NOT NULL,
	`rarity` text DEFAULT 'standard' NOT NULL,
	`availability` text DEFAULT 'free' NOT NULL,
	`prices_json` text DEFAULT '[]' NOT NULL,
	`summary` text,
	`i18n_json` text DEFAULT '{}' NOT NULL,
	`palette_json` text,
	`hero_asset_url` text,
	`render_spec_json` text DEFAULT '{}' NOT NULL,
	`license_kind` text NOT NULL,
	`copyright` text,
	`attribution` text,
	`license_url` text,
	`is_builtin` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`collection_theme`) REFERENCES `cosmetic_collections`(`theme`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `cosmetic_items_scope_idx` ON `cosmetic_items` (`scope`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `cosmetic_items_collection_idx` ON `cosmetic_items` (`collection_theme`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `cosmetic_items_slot_id_idx` ON `cosmetic_items` (`slot`,`id`);
