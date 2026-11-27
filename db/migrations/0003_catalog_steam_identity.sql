CREATE INDEX games_steam_identity ON games(steam_app_id) WHERE steam_app_id IS NOT NULL;
