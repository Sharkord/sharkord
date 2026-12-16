PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_direct_messages` (
	`channel_id` integer PRIMARY KEY NOT NULL,
	`user_one_id` integer NOT NULL,
	`user_two_id` integer,
	`plugin_id` text,
	`user_one_closed_at` integer,
	`user_two_closed_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_one_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_two_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "direct_messages_participant_check" CHECK((user_two_id IS NULL) <> (plugin_id IS NULL))
);
--> statement-breakpoint
INSERT INTO `__new_direct_messages`("channel_id", "user_one_id", "user_two_id", "user_one_closed_at", "user_two_closed_at", "created_at") SELECT "channel_id", "user_one_id", "user_two_id", "user_one_closed_at", "user_two_closed_at", "created_at" FROM `direct_messages`;--> statement-breakpoint
DROP TABLE `direct_messages`;--> statement-breakpoint
ALTER TABLE `__new_direct_messages` RENAME TO `direct_messages`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `direct_messages_pair_unique_idx` ON `direct_messages` (`user_one_id`,`user_two_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `direct_messages_plugin_unique_idx` ON `direct_messages` (`user_one_id`,`plugin_id`);--> statement-breakpoint
CREATE INDEX `direct_messages_user_one_idx` ON `direct_messages` (`user_one_id`);--> statement-breakpoint
CREATE INDEX `direct_messages_user_two_idx` ON `direct_messages` (`user_two_id`);