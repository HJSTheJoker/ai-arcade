import { NextResponse } from "next/server";

import { getActorIdentity } from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { parseDisplayName } from "@/lib/validation";

export async function GET(request: Request) {
  const actor = await getActorIdentity(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = actor.userId;

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured. Set env vars first." },
      { status: 500 }
    );
  }

  const { data, error } = await admin
    .from("profiles")
    .select("display_name")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    userId,
    displayName: data?.display_name ?? `Guest-${userId.slice(0, 6)}`,
  });
}

export async function POST(request: Request) {
  const actor = await getActorIdentity(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = actor.userId;

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured. Set env vars first." },
      { status: 500 }
    );
  }

  const body = (await request.json().catch(() => null)) as { displayName?: unknown } | null;
  const parsed = parseDisplayName(body?.displayName);

  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const displayName = parsed.value;

  const { error } = await admin.from("profiles").upsert(
    {
      id: userId,
      display_name: displayName,
    },
    { onConflict: "id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, displayName });
}
