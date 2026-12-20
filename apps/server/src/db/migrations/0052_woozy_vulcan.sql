CREATE TABLE `password_recovery_codes` (
	`user_id` integer NOT NULL,
	`type` text NOT NULL,
	`code_hash` text NOT NULL,
	`expires_at` integer,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `type`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `settings` ADD `allow_recovery_codes` integer DEFAULT true NOT NULL;