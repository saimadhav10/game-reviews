import { HTTPException } from "hono/http-exception";
import { slugify } from "../shared/validation";
import { igdb, fields, normalizePlatform } from "./igdb";
import { catalogFacets, saveCatalogFacets } from "./catalog-cache";
import type { Env } from "./types";

const KEY = "catalog_sync";
const BATCH = 50;
const DAILY_WRITES = 25_000;
// Main games only; PC = Windows, Linux, Mac; mobile = Android and iOS.
// Other platforms qualify through existing provider community interest.
export const CATALOG_SCOPE =
  "game_type=0 & version_parent=null & (platforms=(3,6,14,34,39) | total_rating_count>0)";
interface SyncState {
  status: string;
  phase: "major" | "catalog";
  total: number;
  ceiling: number;
  majorOffset: number;
  lastId: number;
  checked: number;
  added: number;
  linked: number;
  day: string;
  writesToday: number;
  databaseBytes: number;
  leaseUntil: number;
  nextRunAt: number;
  updatedAt: number;
  error: string;
}
const day = () => new Date(Date.now()).toISOString().slice(0, 10);
async function setting(env: Env, key: string) {
  return (
    await env.DB.prepare("SELECT value FROM settings WHERE key=?")
      .bind(key)
      .first<{ value: string }>()
  )?.value;
}
async function enable(env: Env, enabled: boolean) {
  await env.DB.prepare(
    "INSERT INTO settings(key,value) VALUES('catalog_sync_enabled',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  )
    .bind(enabled ? "1" : "0")
    .run();
}
export async function catalogSyncStatus(env: Env) {
  const [raw, enabled, total] = await Promise.all([
    setting(env, KEY),
    setting(env, "catalog_sync_enabled"),
    setting(env, "catalog_total"),
  ]);
  const state: SyncState | null = raw ? JSON.parse(raw) : null;
  return {
    ...state,
    status: !state
      ? "not-started"
      : state.status === "complete"
        ? "complete"
        : enabled === "0"
          ? "paused"
          : state.status,
    catalogTotal: Number(total || 0),
    dailyWriteBudget: DAILY_WRITES,
    enabled: enabled === "1",
  };
}
export async function startCatalogSync(env: Env) {
  const current = await setting(env, KEY);
  if (current && JSON.parse(current).status !== "complete") {
    await enable(env, true);
    return catalogSyncStatus(env);
  }
  const [count, last] = await Promise.all([
    igdb<{ count: number }>(env, `where ${CATALOG_SCOPE};`, "games/count"),
    igdb(env, `fields id; where ${CATALOG_SCOPE}; sort id desc; limit 1;`),
  ]);
  if (!Number.isSafeInteger(count.count) || !Array.isArray(last))
    throw new Error("Invalid catalog provider response.");
  const state: SyncState = {
    status: "running",
    phase: "major",
    total: count.count,
    ceiling: last[0]?.id ?? 0,
    majorOffset: 0,
    lastId: 0,
    checked: 0,
    added: 0,
    linked: 0,
    day: day(),
    writesToday: 0,
    databaseBytes: 0,
    leaseUntil: 0,
    nextRunAt: 0,
    updatedAt: Date.now(),
    error: "",
  };
  // A refresh on the same day must retain its write allowance consumption.
  if (current) {
    const previous: SyncState = JSON.parse(current);
    if (previous.day === state.day) state.writesToday = previous.writesToday;
  }
  await env.DB.prepare(
    "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  )
    .bind(KEY, JSON.stringify(state))
    .run();
  await enable(env, true);
  return catalogSyncStatus(env);
}
export async function pauseCatalogSync(env: Env) {
  await enable(env, false);
  return catalogSyncStatus(env);
}

export async function runCatalogSync(env: Env) {
  if ((await setting(env, "catalog_sync_enabled")) !== "1")
    return catalogSyncStatus(env);
  const now = Date.now();
  const claimed = await env.DB.prepare(
    `UPDATE settings SET value=json_set(value,'$.leaseUntil',?)
    WHERE key=? AND COALESCE(json_extract(value,'$.leaseUntil'),0)<=?
      AND json_extract(value,'$.status')!='complete'
      AND COALESCE(json_extract(value,'$.nextRunAt'),0)<=?
    RETURNING value`,
  )
    .bind(now + 120000, KEY, now, now)
    .first<{ value: string }>();
  if (!claimed) return catalogSyncStatus(env);
  const state: SyncState = JSON.parse(claimed.value);
  try {
    if (state.day !== day()) {
      state.day = day();
      state.writesToday = 0;
    }
    if (state.writesToday >= DAILY_WRITES - 2_500) {
      state.status = "waiting-for-daily-allowance";
      state.nextRunAt = Date.parse(state.day + "T00:00:00Z") + 86400000;
    } else if (state.databaseBytes >= 400000000) {
      state.status = "storage-limit";
      await enable(env, false);
    } else {
      const query =
        state.phase === "major"
          ? `where ${CATALOG_SCOPE} & total_rating_count>0 & id<=${state.ceiling}; sort total_rating_count desc; limit ${BATCH}; offset ${state.majorOffset};`
          : `where ${CATALOG_SCOPE} & id>${state.lastId} & id<=${state.ceiling}; sort id asc; limit ${BATCH};`;
      const games = await igdb(env, `${fields} ${query}`);
      if (
        !Array.isArray(games) ||
        games.some(
          (game) =>
            !Number.isSafeInteger(game.id) ||
            typeof game.name !== "string" ||
            game.game_type !== 0 ||
            game.version_parent,
        )
      )
        throw new Error(
          "The provider returned entries outside the main-game scope.",
        );
      const facets = await catalogFacets(env);
      const saved = await saveCatalogGames(env, games);
      state.added += saved.added;
      state.linked += saved.linked;
      state.checked += games.length;
      state.writesToday += saved.writes + 4;
      state.databaseBytes = Math.max(state.databaseBytes, saved.bytes);
      for (const game of saved.addedGames) {
        for (const p of game.platforms ?? [])
          if (!facets.platforms.includes(normalizePlatform(p.name)))
            facets.platforms.push(normalizePlatform(p.name));
        for (const genre of game.genres ?? [])
          if (!facets.genres.includes(genre.name))
            facets.genres.push(genre.name);
        if (game.first_release_date) {
          const year = new Date(game.first_release_date * 1000)
            .getUTCFullYear()
            .toString();
          if (!facets.years.includes(year)) facets.years.push(year);
        }
      }
      facets.platforms.sort();
      facets.genres.sort();
      facets.years.sort().reverse();
      await saveCatalogFacets(env, facets);
      if (state.phase === "major") {
        state.majorOffset += games.length;
        if (games.length < BATCH || state.majorOffset >= 5000)
          state.phase = "catalog";
      } else {
        if (games.length) state.lastId = games[games.length - 1].id;
        if (games.length < BATCH) state.status = "complete";
      }
      if (state.status !== "complete") state.status = "running";
      state.error = "";
      state.nextRunAt = 0;
    }
  } catch (error) {
    state.status = "retrying";
    // Never log upstream bodies, credentials, request headers, or access tokens.
    state.error =
      error instanceof HTTPException
        ? error.message
        : "Catalog import will retry after a temporary failure.";
    state.nextRunAt = now + 60000;
  } finally {
    state.leaseUntil = 0;
    state.updatedAt = Date.now();
    await env.DB.prepare(
      "UPDATE settings SET value=? WHERE key=? AND json_extract(value,'$.leaseUntil')=?",
    )
      .bind(JSON.stringify(state), KEY, now + 120000)
      .run();
  }
  return catalogSyncStatus(env);
}

export async function saveCatalogGames(env: Env, games: any[]) {
  if (!games.length)
    return {
      added: 0,
      linked: 0,
      writes: 0,
      bytes: 0,
      addedGames: [] as any[],
    };
  const placeholders = games.map(() => "?").join(",");
  // Separate the indexed lookups so SQLite does not scan the entire catalog.
  const existing = (
    await env.DB.prepare(
      `SELECT rowid,id,igdb_id,title,release_date,steam_app_id FROM games
      WHERE igdb_id IN (${placeholders})
      UNION
      SELECT rowid,id,igdb_id,title,release_date,steam_app_id FROM games
      WHERE title COLLATE NOCASE IN (${placeholders})
      ORDER BY rowid`,
    )
      .bind(...games.map((g) => g.id), ...games.map((g) => g.name))
      .all<{
        id: string;
        igdb_id: number | null;
        title: string;
        release_date: string;
        steam_app_id: number | null;
      }>()
  ).results;
  const steamIds = [
    ...new Set(
      games.flatMap((game) => {
        const url = (game.websites ?? [])
          .map((site: any) => String(site.url))
          .find((value: string) =>
            /^https?:\/\/store\.steampowered\.com\/app\/\d+/.test(value),
          );
        return url ? [Number(url.match(/\/app\/(\d+)/)[1])] : [];
      }),
    ),
  ];
  if (steamIds.length) {
    const steamMatches = (
      await env.DB.prepare(
        `SELECT id,igdb_id,title,release_date,steam_app_id FROM games WHERE steam_app_id IN (${steamIds.map(() => "?").join(",")})`,
      )
        .bind(...steamIds)
        .all<(typeof existing)[number]>()
    ).results;
    for (const row of steamMatches)
      if (!existing.some((entry) => entry.id === row.id)) existing.push(row);
  }
  const statements: D1PreparedStatement[] = [];
  const changes: { kind: "added" | "linked"; game: any }[] = [];
  for (const game of games) {
    if (existing.some((row) => row.igdb_id === game.id)) continue;
    const date = game.first_release_date
      ? new Date(game.first_release_date * 1000).toISOString().slice(0, 10)
      : "";
    const steamUrl = (game.websites ?? [])
      .map((w: any) => String(w.url))
      .find((url: string) =>
        /^https?:\/\/store\.steampowered\.com\/app\/\d+/.test(url),
      );
    const steamId = steamUrl ? Number(steamUrl.match(/\/app\/(\d+)/)[1]) : null;
    const steamMatch = steamId
      ? existing.find((row) => row.steam_app_id === steamId)
      : undefined;
    if (steamMatch?.igdb_id !== null && steamMatch?.igdb_id !== undefined)
      continue;
    const match =
      steamMatch ??
      existing.find(
        (row) =>
          row.igdb_id === null &&
          row.title.toLowerCase() === game.name.toLowerCase() &&
          date &&
          row.release_date.slice(0, 4) === date.slice(0, 4),
      );
    if (match) {
      statements.push(
        env.DB.prepare(
          "UPDATE games SET igdb_id=? WHERE id=? AND igdb_id IS NULL RETURNING id",
        ).bind(game.id, match.id),
      );
      match.igdb_id = game.id;
      changes.push({ kind: "linked", game });
      continue;
    }
    const companies = game.involved_companies ?? [];
    const image = (id: string | undefined, size: string) =>
      id && /^[a-zA-Z0-9_]+$/.test(id)
        ? `https://images.igdb.com/igdb/image/upload/${size}/${id}.jpg`
        : "";
    statements.push(
      env.DB.prepare(
        `INSERT INTO games(id,title,description,platforms,genres,release_date,developer,publisher,cover_url,hero_url,steam_app_id,igdb_id,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(igdb_id) DO NOTHING RETURNING id`,
      ).bind(
        `${slugify(game.name)}-${game.id}`,
        game.name,
        String(game.summary ?? "More information will be added soon.").slice(
          0,
          5000,
        ),
        JSON.stringify(
          (game.platforms ?? []).map((p: any) => normalizePlatform(p.name)),
        ),
        JSON.stringify((game.genres ?? []).map((g: any) => g.name)),
        date,
        companies
          .filter((v: any) => v.developer)
          .map((v: any) => v.company.name)
          .join(", "),
        companies
          .filter((v: any) => v.publisher)
          .map((v: any) => v.company.name)
          .join(", "),
        image(game.cover?.image_id, "t_cover_big"),
        image(game.artworks?.[0]?.image_id, "t_1080p"),
        steamId,
        game.id,
        Date.now(),
      ),
    );
    changes.push({ kind: "added", game });
    existing.push({
      id: `${slugify(game.name)}-${game.id}`,
      igdb_id: game.id,
      title: game.name,
      release_date: date,
      steam_app_id: steamId,
    });
  }
  const results = statements.length ? await env.DB.batch(statements) : [];
  return {
    added: results.filter(
      (result, index) =>
        changes[index].kind === "added" && result.results.length > 0,
    ).length,
    linked: results.filter(
      (result, index) =>
        changes[index].kind === "linked" && result.results.length > 0,
    ).length,
    addedGames: results.flatMap((result, index) =>
      changes[index].kind === "added" && result.results.length > 0
        ? [changes[index].game]
        : [],
    ),
    writes: results.reduce(
      (sum, result) => sum + (result.meta.rows_written ?? 0),
      0,
    ),
    bytes: Math.max(0, ...results.map((result) => result.meta.size_after ?? 0)),
  };
}
