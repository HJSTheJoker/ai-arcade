import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export async function getUserIdFromAuthorizationHeader(
  authorization: string | null
): Promise<string | null> {
  if (!authorization || !authorization.startsWith("Bearer ")) return null;

  const token = authorization.slice("Bearer ".length).trim();
  if (!token) return null;

  const admin = getSupabaseAdminClient();
  if (!admin) return null;

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;

  return data.user.id;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

export type ActorIdentity = {
  userId: string;
  isGuest: boolean;
};

export async function getActorIdentity(request: Request): Promise<ActorIdentity | null> {
  const authUserId = await getUserIdFromAuthorizationHeader(request.headers.get("authorization"));
  if (authUserId) {
    return { userId: authUserId, isGuest: false };
  }

  const guestId = request.headers.get("x-guest-id")?.trim() ?? "";
  if (!guestId || !isUuid(guestId)) return null;

  return { userId: guestId, isGuest: true };
}
