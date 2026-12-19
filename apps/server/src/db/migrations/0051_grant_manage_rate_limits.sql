INSERT OR IGNORE INTO `role_permissions` (`role_id`, `permission`, `created_at`) SELECT `role_id`, 'MANAGE_RATE_LIMITS', unixepoch() FROM `role_permissions` WHERE `permission` = 'MANAGE_SETTINGS';
