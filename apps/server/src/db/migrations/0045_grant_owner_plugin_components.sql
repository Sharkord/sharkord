-- owners previously saw every restricted component with at least one grant.
INSERT OR IGNORE INTO plugin_capability_roles (plugin_id, type, name, role_id, created_at)
SELECT c.plugin_id, c.type, c.name, 1, unixepoch() * 1000
FROM plugin_capabilities AS c
WHERE c.type = 'component' AND c.mode = 'restricted'
  AND EXISTS (
    SELECT 1 FROM plugin_capability_roles AS r
    WHERE r.plugin_id = c.plugin_id AND r.type = c.type AND r.name = c.name
  );
