import { NextResponse } from "next/server";

import { getActorIdentity } from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { parseDisplayName, parseScoreInput } from "@/lib/validation";

const recentSubmissions = new Map<string, number>();
const RATE_LIMIT_MS = 1200;

export async function POST(request: Request) {
  const actor = await getActorIdentity(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = actor.userId;
  const headerDisplayName = request.headers.get("x-display-name");

  const now = Date.now();
  const lastSubmissionAt = recentSubmissions.get(userId) ?? 0;
  if (now - lastSubmissionAt < RATE_LIMIT_MS) {
    return NextResponse.json({ error: "Too many submissions. Slow down slightly." }, { status: 429 });
  }
  recentSubmissions.set(userId, now);

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured. Set env vars first." },
      { status: 500 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = parseScoreInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { slug, score, seed, durationMs } = parsed.value;
  const parsedName = parseDisplayName(headerDisplayName ?? `Guest-${userId.slice(0, 6)}`);
  const displayName = parsedName.ok ? parsedName.value : `Guest-${userId.slice(0, 6)}`;

  const profileInsert = await admin.from("profiles").upsert(
    {
      id: userId,
      display_name: displayName,
    },
    { onConflict: "id", ignoreDuplicates: true }
  );

  if (profileInsert.error) {
    return NextResponse.json({ error: profileInsert.error.message }, { status: 500 });
  }

  const gameUpsert = await admin
    .from("games")
    .upsert(
      {
        slug,
        title: slug,
      },
      { onConflict: "slug" }
    )
    .select("id")
    .single();

  if (gameUpsert.error || !gameUpsert.data) {
    return NextResponse.json({ error: gameUpsert.error?.message ?? "Game lookup failed." }, { status: 500 });
  }

  const insert = await admin.from("scores").insert({
    game_id: gameUpsert.data.id,
    user_id: userId,
    score,
    seed,
    duration_ms: durationMs,
  });

  if (insert.error) {
    return NextResponse.json({ error: insert.error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
