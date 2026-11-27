-- Keep the original game URL when IGDB uses a different spelling for the same
-- Steam product. Remove the imported metadata duplicate only if it has no user
-- contributions or suggestion references. These guards make reruns safe.
DELETE FROM games
WHERE id = 'baldur-s-gate-iii-119171'
  AND steam_app_id = 1086940 AND igdb_id = 119171
  AND EXISTS (
    SELECT 1 FROM games AS original
    WHERE original.id = 'baldurs-gate-3'
      AND original.steam_app_id = 1086940 AND original.igdb_id IS NULL
  )
  AND NOT EXISTS (SELECT 1 FROM ratings WHERE game_id = games.id)
  AND NOT EXISTS (SELECT 1 FROM reviews WHERE game_id = games.id)
  AND NOT EXISTS (SELECT 1 FROM game_suggestions WHERE game_id = games.id);

UPDATE games SET igdb_id = 119171
WHERE id = 'baldurs-gate-3' AND steam_app_id = 1086940 AND igdb_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM games WHERE igdb_id = 119171);
