-- The Opinion section leaves the site. The collection is hidden, not deleted, so an editor can bring it back.
UPDATE "Collection" SET "hidden" = true WHERE "slug" = 'lekh-vichar';

UPDATE "SiteRevision" SET "payload" = jsonb_set("payload", '{groups}', (
  SELECT jsonb_agg(jsonb_set(g.value, '{items}', COALESCE((
    SELECT jsonb_agg(item.value ORDER BY item.i) FROM jsonb_array_elements(g.value->'items') WITH ORDINALITY AS item(value, i)
    WHERE item.value->>'href' <> '/topics/lekh-vichar'), '[]'::jsonb)) ORDER BY g.i)
  FROM jsonb_array_elements("payload"->'groups') WITH ORDINALITY AS g(value, i)))
WHERE "documentKey" = 'menus' AND "payload"::text LIKE '%/topics/lekh-vichar%';
