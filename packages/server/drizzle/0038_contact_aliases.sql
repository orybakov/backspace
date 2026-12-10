CREATE TABLE `contact_aliases` (
	`owner_id` text NOT NULL,
	`target_id` text NOT NULL,
	`alias` text NOT NULL,
	PRIMARY KEY(`owner_id`, `target_id`),
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`target_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_contact_aliases_target_id` ON `contact_aliases` (`target_id`);
