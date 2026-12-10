CREATE TABLE IF NOT EXISTS `cosmetic_entitlements` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_type` text DEFAULT 'user' NOT NULL,
	`subject_id` text NOT NULL,
	`item_key` text NOT NULL,
	`source` text NOT NULL,
	`granted_at` integer NOT NULL,
	`revoked_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `cosmetic_entitlements_active_idx` ON `cosmetic_entitlements` (`subject_type`,`subject_id`,`item_key`) WHERE revoked_at IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `cosmetic_entitlements_subject_idx` ON `cosmetic_entitlements` (`subject_type`,`subject_id`);
