"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type ArcadeContextValue = {
  loading: boolean;
  supabaseEnabled: boolean;
  userId: string | null;
  displayName: string;
  accessToken: string | null;
  setDisplayName: (value: string) => Promise<{ ok: boolean; message: string }>;
  sendMagicLink: (email: string) => Promise<{ ok: boolean; message: string }>;
};

const STORAGE_GUEST_ID = "arcade_guest_id";
const STORAGE_NAME = "arcade_display_name";

const ArcadeContext = createContext<ArcadeContextValue | null>(null);

function defaultGuestName(id: string) {
  return `Guest-${id.slice(0, 6)}`;
}

function ensureLocalGuestIdentity() {
  const guestId = localStorage.getItem(STORAGE_GUEST_ID) ?? crypto.randomUUID();
  localStorage.setItem(STORAGE_GUEST_ID, guestId);

  const name = localStorage.getItem(STORAGE_NAME) ?? defaultGuestName(guestId);
  localStorage.setItem(STORAGE_NAME, name);

  return { guestId, name };
}

async function fetchProfile(accessToken: string) {
  return fetchProfileForIdentity({ accessToken, guestId: null });
}

async function fetchProfileForIdentity({
  accessToken,
  guestId,
}: {
  accessToken: string | null;
  guestId: string | null;
}) {
  const res = await fetch("/api/profile", {
    method: "GET",
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(guestId ? { "x-guest-id": guestId } : {}),
    },
  });

  if (!res.ok) return null;
  const payload = (await res.json()) as { displayName?: string };
  return payload.displayName ?? null;
}

export function ArcadeProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [supabaseEnabled, setSupabaseEnabled] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [displayName, setDisplayNameState] = useState("Guest");
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const supabase = useMemo(() => getSupabaseBrowserClient(), []);

  const applySession = useCallback(async (session: Session | null) => {
    if (!session) {
      const local = ensureLocalGuestIdentity();
      setUserId(local.guestId);
      setAccessToken(null);
      const profileName = await fetchProfileForIdentity({ accessToken: null, guestId: local.guestId });
      if (profileName) {
        setDisplayNameState(profileName);
        localStorage.setItem(STORAGE_NAME, profileName);
      } else {
        setDisplayNameState(local.name);
      }
      return;
    }

    setUserId(session.user.id);
    setAccessToken(session.access_token);

    const profileName = await fetchProfile(session.access_token);
    if (profileName) {
      setDisplayNameState(profileName);
      localStorage.setItem(STORAGE_NAME, profileName);
      return;
    }

    const fallback = localStorage.getItem(STORAGE_NAME) ?? defaultGuestName(session.user.id);
    setDisplayNameState(fallback);
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function init() {
      if (!supabase) {
        const local = ensureLocalGuestIdentity();
        if (!active) return;
        setSupabaseEnabled(false);
        setUserId(local.guestId);
        setDisplayNameState(local.name);
        setLoading(false);
        return;
      }

      setSupabaseEnabled(true);

      const sessionRes = await supabase.auth.getSession();
      let session = sessionRes.data.session;

      if (!session) {
        const anonymousRes = await supabase.auth.signInAnonymously();
        if (!anonymousRes.error) {
          session = anonymousRes.data.session;
        }
      }

      if (!active) return;
      await applySession(session);
      setLoading(false);

      const authListener = supabase.auth.onAuthStateChange((_event, nextSession) => {
        void applySession(nextSession);
      });
      unsubscribe = () => {
        authListener.data.subscription.unsubscribe();
      };
    }

    void init();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [applySession, supabase]);

  const setDisplayName = useCallback(
    async (value: string) => {
      const nextName = value.trim();
      if (nextName.length < 2 || nextName.length > 30) {
        return { ok: false, message: "Display name must be 2-30 characters." };
      }

      if (!supabase || !accessToken) {
        if (userId) {
          const guestRes = await fetch("/api/profile", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-guest-id": userId,
            },
            body: JSON.stringify({ displayName: nextName }),
          });

          if (guestRes.ok) {
            setDisplayNameState(nextName);
            localStorage.setItem(STORAGE_NAME, nextName);
            return { ok: true, message: "Display name updated." };
          }
        }

        setDisplayNameState(nextName);
        localStorage.setItem(STORAGE_NAME, nextName);
        return { ok: true, message: "Saved locally for guest mode." };
      }

      const res = await fetch("/api/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ displayName: nextName }),
      });

      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        return { ok: false, message: payload.error ?? "Failed to save profile name." };
      }

      setDisplayNameState(nextName);
      localStorage.setItem(STORAGE_NAME, nextName);
      return { ok: true, message: "Display name updated." };
    },
    [accessToken, supabase, userId]
  );

  const sendMagicLink = useCallback(
    async (email: string) => {
      if (!supabase) {
        return {
          ok: false,
          message: "Supabase is not configured. Add env vars first.",
        };
      }

      const value = email.trim();
      if (!value.includes("@")) {
        return { ok: false, message: "Enter a valid email address." };
      }

      const { error } = await supabase.auth.signInWithOtp({
        email: value,
        options: {
          emailRedirectTo: window.location.origin,
        },
      });

      if (error) {
        return { ok: false, message: error.message };
      }

      return {
        ok: true,
        message: "Magic link sent. Open your email to sign in.",
      };
    },
    [supabase]
  );

  const value = useMemo<ArcadeContextValue>(
    () => ({
      loading,
      supabaseEnabled,
      userId,
      displayName,
      accessToken,
      setDisplayName,
      sendMagicLink,
    }),
    [loading, supabaseEnabled, userId, displayName, accessToken, setDisplayName, sendMagicLink]
  );

  return <ArcadeContext.Provider value={value}>{children}</ArcadeContext.Provider>;
}

export function useArcade() {
  const ctx = useContext(ArcadeContext);
  if (!ctx) {
    throw new Error("useArcade must be used within ArcadeProvider");
  }
  return ctx;
}
