INSERT OR IGNORE INTO `role_permissions` (`role_id`, `permission`, `created_at`) SELECT `id`, 'RESET_USER_PASSWORDS', unixepoch() FROM `roles` WHERE `id` = 1;
