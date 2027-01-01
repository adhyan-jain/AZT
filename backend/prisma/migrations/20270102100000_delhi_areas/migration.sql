-- Delhi zones and NCR join Janakpuri in the Delhi menu.
INSERT INTO "Collection" ("slug", "label", "type", "order", "emptyText") VALUES
  ('west-delhi', 'West Delhi', 'TOPIC', 6, ''),
  ('east-delhi', 'East Delhi', 'TOPIC', 6, ''),
  ('north-delhi', 'North Delhi', 'TOPIC', 6, ''),
  ('south-delhi', 'South Delhi', 'TOPIC', 6, ''),
  ('central-delhi', 'Central Delhi', 'TOPIC', 6, ''),
  ('ncr', 'NCR', 'TOPIC', 6, '')
ON CONFLICT ("slug") DO NOTHING;

-- Only a Delhi group still holding just the two first seeded links is extended, so an editor's changes are kept.
UPDATE "SiteRevision" r SET "payload" = jsonb_set(r."payload", ARRAY['groups', (g.i - 1)::text, 'items'],
  jsonb_build_array(g.value->'items'->0) || '[{"label": "West Delhi", "href": "/topics/west-delhi"}, {"label": "East Delhi", "href": "/topics/east-delhi"}, {"label": "North Delhi", "href": "/topics/north-delhi"}, {"label": "South Delhi", "href": "/topics/south-delhi"}, {"label": "Central Delhi", "href": "/topics/central-delhi"}, {"label": "NCR", "href": "/topics/ncr"}]'::jsonb || jsonb_build_array(g.value->'items'->1))
FROM (SELECT s."id", x.value, x.i FROM "SiteRevision" s, jsonb_array_elements(s."payload"->'groups') WITH ORDINALITY AS x(value, i)
  WHERE s."documentKey" = 'menus') g
WHERE r."id" = g."id" AND jsonb_array_length(g.value->'items') = 2
  AND g.value->'items'->0->>'href' = '/topics/janakpuri' AND g.value->'items'->1->>'href' = '/topics/delhi-police';
