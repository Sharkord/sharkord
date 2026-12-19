CREATE INDEX `messages_channel_user_created_idx` ON `messages` (`channel_id`,`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `messages_channel_plugin_created_idx` ON `messages` (`channel_id`,`plugin_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `messages_channel_pinned_created_idx` ON `messages` (`channel_id`,`pinned`,`created_at`);