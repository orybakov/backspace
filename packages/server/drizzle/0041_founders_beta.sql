CREATE TABLE `user_daily_activity` (
	`user_id` text NOT NULL,
	`day` text NOT NULL,
	`sent_message` integer DEFAULT 0 NOT NULL,
	`joined_voice` integer DEFAULT 0 NOT NULL,
	`shop_action` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`user_id`, `day`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_user_daily_activity_day` ON `user_daily_activity` (`day`);--> statement-breakpoint
CREATE TABLE `user_activation_milestones` (
	`user_id` text PRIMARY KEY NOT NULL,
	`signed_up_at` integer NOT NULL,
	`invite_redeemed_at` integer,
	`first_space_join_at` integer,
	`first_message_at` integer,
	`first_voice_at` integer,
	`first_shop_claim_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `users` ADD `founder_number` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_users_founder_number` ON `users` (`founder_number`) WHERE founder_number IS NOT NULL;