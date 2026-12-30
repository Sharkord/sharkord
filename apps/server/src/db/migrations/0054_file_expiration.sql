ALTER TABLE `files` ADD `expires_at` integer;--> statement-breakpoint
CREATE INDEX `files_expires_idx` ON `files` (`expires_at`);--> statement-breakpoint
ALTER TABLE `messages` ADD `files_expired` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `storage_file_expiration_seconds` integer;