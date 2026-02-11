import { NextResponse } from "next/server";

import type { LeaderboardEntry, LeaderboardPeriod } from "@/lib/types";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

function getPeriodStart(period: LeaderboardPeriod): string | null {
  const now = new Date();

  if (period === "all_time" || period === "personal_best") return null;

  if (period === "daily") {
    const d = new Date(now);
    d.setUTCHours(0, 0, 0, 0);
    return d.toISOString();
  }

  if (period === "weekly") {
    const d = new Date(now);
    const day = d.getUTCDay();
    const diffToMonday = (day + 6) % 7;
    d.setUTCDate(d.getUTCDate() - diffToMonday);
    d.setUTCHours(0, 0, 0, 0);
    return d.toISOString();
  }

  if (period === "monthly") {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return d.toISOString();
  }

  if (period === "yearly") {
    const d = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    return d.toISOString();
  }

  return null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const slug = url.searchParams.get("slug")?.trim();
  const periodParam = (url.searchParams.get("period") ?? "daily") as LeaderboardPeriod;
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") ?? 20)));

  const periodAllowList: LeaderboardPeriod[] = [
    "daily",
    "weekly",
    "monthly",
    "yearly",
    "all_time",
    "personal_best",
  ];

  if (!slug) {
    return NextResponse.json({ error: "Missing slug query parameter." }, { status: 400 });
  }

  if (!periodAllowList.includes(periodParam)) {
    return NextResponse.json({ error: "Invalid period query parameter." }, { status: 400 });
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured. Set env vars first." },
      { status: 500 }
    );
  }

  const gameLookup = await admin.from("games").select("id").eq("slug", slug).maybeSingle();
  if (gameLookup.error) {
    return NextResponse.json({ error: gameLookup.error.message }, { status: 500 });
  }

  if (!gameLookup.data) {
    return NextResponse.json({ slug, period: periodParam, entries: [] });
  }

  let query = admin
    .from("scores")
    .select("score, created_at, user_id, profiles(display_name)")
    .eq("game_id", gameLookup.data.id)
    .order("score", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(1000);

  const periodStart = getPeriodStart(periodParam);
  if (periodStart) {
    query = query.gte("created_at", periodStart);
  }

  const rowsResult = await query;
  if (rowsResult.error) {
    return NextResponse.json({ error: rowsResult.error.message }, { status: 500 });
  }

  const rows = rowsResult.data as Array<{
    score: number;
    created_at: string;
    user_id: string;
    profiles: { display_name: string | null } | { display_name: string | null }[] | null;
  }>;

  const normalized = rows.map((row) => {
    const nameFromRelation = Array.isArray(row.profiles)
      ? row.profiles[0]?.display_name
      : row.profiles?.display_name;

    return {
      score: row.score,
      createdAt: row.created_at,
      userId: row.user_id,
      displayName: nameFromRelation ?? `Guest-${row.user_id.slice(0, 6)}`,
    };
  });

  const deduped =
    periodParam === "personal_best"
      ? (() => {
          const seen = new Set<string>();
          const unique: typeof normalized = [];
          for (const row of normalized) {
            if (seen.has(row.userId)) continue;
            seen.add(row.userId);
            unique.push(row);
          }
          return unique;
        })()
      : normalized;

  const entries: LeaderboardEntry[] = deduped.slice(0, limit).map((row, idx) => ({
    rank: idx + 1,
    score: row.score,
    displayName: row.displayName,
    userId: row.userId,
    createdAt: row.createdAt,
  }));

  return NextResponse.json({ slug, period: periodParam, entries });
}
