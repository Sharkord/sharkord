-- v2 overrides cannot be mapped to plugin-defined keys. require review before reactivation.
UPDATE plugin_data SET enabled = 0 WHERE plugin_id IN (
  SELECT plugin_id FROM plugin_capabilities WHERE type IN ('command', 'action', 'http_route')
);
--> statement-breakpoint
DELETE FROM plugin_capability_roles WHERE type IN ('command', 'action', 'http_route');
--> statement-breakpoint
DELETE FROM plugin_capabilities WHERE type IN ('command', 'action', 'http_route');
--> statement-breakpoint
UPDATE plugin_capabilities SET name = 'pages' WHERE type = 'component' AND name = 'full_screen';
--> statement-breakpoint
UPDATE plugin_capability_roles SET name = 'pages' WHERE type = 'component' AND name = 'full_screen';
