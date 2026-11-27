CREATE INDEX games_title_nocase ON games(title COLLATE NOCASE);
CREATE INDEX games_added ON games(created_at DESC, title);
CREATE VIRTUAL TABLE games_search USING fts5(title, content='games', content_rowid='rowid', tokenize='trigram');
INSERT INTO games_search(games_search) VALUES('rebuild');
INSERT INTO settings(key,value) SELECT 'catalog_total',CAST(COUNT(*) AS TEXT) FROM games;
CREATE TRIGGER games_catalog_insert AFTER INSERT ON games BEGIN
  INSERT INTO games_search(rowid,title) VALUES(new.rowid,new.title);
  UPDATE settings SET value=CAST(value AS INTEGER)+1 WHERE key='catalog_total';
  DELETE FROM provider_cache WHERE key='catalog:facets';
END;
CREATE TRIGGER games_catalog_delete AFTER DELETE ON games BEGIN
  INSERT INTO games_search(games_search,rowid,title) VALUES('delete',old.rowid,old.title);
  UPDATE settings SET value=CAST(value AS INTEGER)-1 WHERE key='catalog_total';
  DELETE FROM provider_cache WHERE key='catalog:facets';
END;
CREATE TRIGGER games_catalog_update AFTER UPDATE OF title,platforms,genres,release_date ON games BEGIN
  INSERT INTO games_search(games_search,rowid,title) VALUES('delete',old.rowid,old.title);
  INSERT INTO games_search(rowid,title) VALUES(new.rowid,new.title);
  DELETE FROM provider_cache WHERE key='catalog:facets';
END;
