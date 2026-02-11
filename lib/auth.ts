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
