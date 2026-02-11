"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GameManifest, ArcadeBridgeMessage } from "@/lib/types";
import { useArcade } from "@/components/arcade-provider";

function isArcadeBridgeMessage(value: unknown): value is ArcadeBridgeMessage {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.type === "string" && typeof candidate.slug === "string";
}

export function PlayShell({ game }: { game: GameManifest }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [latestScore, setLatestScore] = useState<number>(0);
  const [submitStatus, setSubmitStatus] = useState<string>("");
  const [lastSubmittedKey, setLastSubmittedKey] = useState<string>("");

  const { accessToken, displayName, loading, userId } = useArcade();

  const submitScore = useCallback(
    async (score: number, seed?: number) => {
      setSubmitStatus("Submitting score...");

      const res = await fetch("/api/scores", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...(!accessToken && userId ? { "x-guest-id": userId } : {}),
          ...(displayName ? { "x-display-name": displayName } : {}),
        },
        body: JSON.stringify({
          slug: game.slug,
          score,
          seed,
        }),
      });

      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        setSubmitStatus(payload.error ?? "Score submission failed.");
        return;
      }

      setSubmitStatus("Score submitted.");
    },
    [accessToken, displayName, game.slug, userId]
  );

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const frameWindow = iframeRef.current?.contentWindow;
      if (!frameWindow || event.source !== frameWindow) return;
      if (!isArcadeBridgeMessage(event.data)) return;
      if (event.data.slug !== game.slug) return;

      if (event.data.type === "arcade:score") {
        setLatestScore(Math.max(0, Math.floor(event.data.score)));
      }

      if (event.data.type === "arcade:gameover") {
        const finalScore = Math.max(0, Math.floor(event.data.finalScore));
        setLatestScore(finalScore);

        const uniqueKey = `${game.slug}:${finalScore}:${event.data.timestamp ?? ""}`;
        if (uniqueKey === lastSubmittedKey) return;
        setLastSubmittedKey(uniqueKey);

        if (!accessToken && !userId) {
          setSubmitStatus("Sign-in/session missing. Score not synced yet.");
          return;
        }

        void submitScore(finalScore, event.data.seed);
      }
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [accessToken, game.slug, lastSubmittedKey, submitScore, userId]);

  return (
    <section className="play-grid">
      <div className="card player-shell">
        <div className="player-head">
          <div>
            <h2>{game.title}</h2>
            <p className="muted">Player: {loading ? "Loading..." : displayName}</p>
          </div>
          <div className="score-pill">Live score: {latestScore.toLocaleString()}</div>
        </div>

        <div className="iframe-wrap">
          <iframe
            ref={iframeRef}
            title={`${game.title} game`}
            src={game.embedPath}
            loading="lazy"
            allow="fullscreen"
          />
        </div>

        {submitStatus ? <p className="status">{submitStatus}</p> : null}
      </div>
    </section>
  );
}
