import { HTTPException } from "hono/http-exception";
import type { Env } from "./types";

let twitchToken: { client: string; token: string; expires: number } | null =
  null;

export async function igdb<T = Record<string, any>[]>(
  env: Env,
  query: string,
  endpoint = "games",
): Promise<T> {
  if (!env.IGDB_CLIENT_ID || !env.IGDB_CLIENT_SECRET)
    throw new HTTPException(503, {
      message:
        "IGDB catalog import needs your free Twitch application credentials.",
    });
  if (
    !twitchToken ||
    twitchToken.client !== env.IGDB_CLIENT_ID ||
    twitchToken.expires < Date.now()
  ) {
    const response = await fetch("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id: env.IGDB_CLIENT_ID,
        client_secret: env.IGDB_CLIENT_SECRET,
        grant_type: "client_credentials",
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      throw new HTTPException(502, {
        message:
          "The game catalog provider could not authenticate. Check your IGDB configuration.",
      });
    const token = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    twitchToken = {
      client: env.IGDB_CLIENT_ID,
      token: token.access_token,
      expires: Date.now() + (token.expires_in - 60) * 1000,
    };
  }
  const response = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
    method: "POST",
    headers: {
      "Client-ID": env.IGDB_CLIENT_ID,
      Authorization: `Bearer ${twitchToken.token}`,
    },
    body: query,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new HTTPException(502, {
      message: "The game catalog is unavailable. Please retry later.",
    });
  return response.json() as Promise<T>;
}
export const fields =
  "fields game_type,version_parent,id,name,summary,first_release_date,cover.image_id,artworks.image_id,genres.name,platforms.name,involved_companies.company.name,involved_companies.developer,involved_companies.publisher,websites.url;";
export function normalizePlatform(value: string) {
  const aliases: Record<string, string> = {
    "PC (Microsoft Windows)": "PC",
    "PlayStation 5": "PS5",
    "PlayStation 4": "PS4",
    "PlayStation 3": "PS3",
    "PlayStation 2": "PS2",
    "Xbox Series X|S": "Xbox Series",
    "Xbox One": "Xbox One",
    "Nintendo Switch": "Switch",
    "Nintendo Switch 2": "Switch 2",
    Mac: "Mac",
    Linux: "Linux",
    Android: "Android",
    iOS: "iOS",
  };
  return aliases[value] ?? value;
}

const genreNames: Record<string, string> = {
  "Role-playing (RPG)": "RPG",
  Platform: "Platformer",
  Simulator: "Simulation",
};
export function normalizeGenre(value: string) {
  return genreNames[value] ?? value;
}
export function genreAliases(value: string) {
  const canonical = normalizeGenre(value);
  return [
    ...new Set([
      canonical,
      ...Object.keys(genreNames).filter(
        (key) => normalizeGenre(key) === canonical,
      ),
    ]),
  ];
}
export function platformAliases(value: string) {
  const canonical = normalizePlatform(value);
  const providerNames = [
    "PC (Microsoft Windows)",
    "PlayStation 5",
    "PlayStation 4",
    "PlayStation 3",
    "PlayStation 2",
    "Xbox Series X|S",
    "Nintendo Switch",
    "Nintendo Switch 2",
  ];
  return [
    ...new Set([
      canonical,
      ...providerNames.filter((name) => normalizePlatform(name) === canonical),
    ]),
  ];
}
