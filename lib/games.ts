import fs from "node:fs/promises";
import path from "node:path";

import type { GameManifest } from "@/lib/types";

function isString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseManifest(raw: unknown, source: string): GameManifest {
  if (!raw || typeof raw !== "object") {
    throw new Error(`Invalid game manifest in ${source}: expected object.`);
  }

  const value = raw as Record<string, unknown>;

  if (!isString(value.slug)) throw new Error(`Invalid game manifest in ${source}: slug required.`);
  if (!isString(value.title)) throw new Error(`Invalid game manifest in ${source}: title required.`);
  if (!isString(value.description)) {
    throw new Error(`Invalid game manifest in ${source}: description required.`);
  }
  if (!isString(value.category)) {
    throw new Error(`Invalid game manifest in ${source}: category required.`);
  }
  if (!isString(value.embedPath)) {
    throw new Error(`Invalid game manifest in ${source}: embedPath required.`);
  }
  if (!Array.isArray(value.tags) || value.tags.some((t) => typeof t !== "string")) {
    throw new Error(`Invalid game manifest in ${source}: tags must be a string array.`);
  }
  if (typeof value.supportsLeaderboard !== "boolean") {
    throw new Error(`Invalid game manifest in ${source}: supportsLeaderboard must be boolean.`);
  }
  if (typeof value.supportsGuest !== "boolean") {
    throw new Error(`Invalid game manifest in ${source}: supportsGuest must be boolean.`);
  }
  if (!isString(value.version)) {
    throw new Error(`Invalid game manifest in ${source}: version required.`);
  }

  return {
    slug: value.slug,
    title: value.title,
    description: value.description,
    category: value.category,
    embedPath: value.embedPath,
    tags: value.tags as string[],
    supportsLeaderboard: value.supportsLeaderboard,
    supportsGuest: value.supportsGuest,
    version: value.version,
    thumbnailPath: typeof value.thumbnailPath === "string" ? value.thumbnailPath : undefined,
  };
}

const gamesDir = path.join(process.cwd(), "content", "games");

export async function getAllGames(): Promise<GameManifest[]> {
  const files = await fs.readdir(gamesDir, { withFileTypes: true });
  const jsonFiles = files.filter((f) => f.isFile() && f.name.endsWith(".json"));

  const games: GameManifest[] = [];
  for (const file of jsonFiles) {
    const fullPath = path.join(gamesDir, file.name);
    const raw = await fs.readFile(fullPath, "utf8");
    const parsed = parseManifest(JSON.parse(raw), file.name);
    games.push(parsed);
  }

  games.sort((a, b) => a.title.localeCompare(b.title));
  return games;
}

export async function getGameBySlug(slug: string): Promise<GameManifest | null> {
  const all = await getAllGames();
  return all.find((g) => g.slug === slug) ?? null;
}
