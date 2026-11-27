import type { Env } from "./types";

export interface CatalogFacets {
  platforms: string[];
  genres: string[];
  years: string[];
}
export async function catalogFacets(env: Env): Promise<CatalogFacets> {
  const cache = await env.DB.prepare(
    "SELECT value FROM provider_cache WHERE key='catalog:facets' AND expires_at>?",
  )
    .bind(Date.now())
    .first<{ value: string }>();
  if (cache) return JSON.parse(cache.value);
  const [platforms, genres, years] = await Promise.all([
    env.DB.prepare(
      "SELECT DISTINCT value FROM games,json_each(games.platforms) ORDER BY value",
    ).all<{ value: string }>(),
    env.DB.prepare(
      "SELECT DISTINCT value FROM games,json_each(games.genres) ORDER BY value",
    ).all<{ value: string }>(),
    env.DB.prepare(
      "SELECT DISTINCT substr(release_date,1,4) AS year FROM games WHERE length(release_date)>=4 ORDER BY year DESC",
    ).all<{ year: string }>(),
  ]);
  const facets = {
    platforms: platforms.results.map((x) => x.value),
    genres: genres.results.map((x) => x.value),
    years: years.results.map((x) => x.year),
  };
  await saveCatalogFacets(env, facets);
  return facets;
}
export async function saveCatalogFacets(env: Env, facets: CatalogFacets) {
  await env.DB.prepare(
    "INSERT INTO provider_cache(key,value,expires_at) VALUES('catalog:facets',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,expires_at=excluded.expires_at",
  )
    .bind(JSON.stringify(facets), Date.now() + 21600000)
    .run();
}
