"use client";

import { useEffect, useMemo, useState } from "react";

import type { LeaderboardEntry, LeaderboardPeriod } from "@/lib/types";
import { leaderboardPeriods } from "@/lib/types";

type LeaderboardResponse = {
  slug: string;
  period: LeaderboardPeriod;
  entries: LeaderboardEntry[];
};

const periodLabels: Record<LeaderboardPeriod, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
  all_time: "All-Time",
  personal_best: "Personal Best",
};

export function LeaderboardPanel({ slug }: { slug: string }) {
  const [period, setPeriod] = useState<LeaderboardPeriod>("daily");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);

      const res = await fetch(`/api/leaderboard?slug=${encodeURIComponent(slug)}&period=${period}&limit=20`, {
        cache: "no-store",
      });

      if (!res.ok) {
        if (!cancelled) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          setError(payload.error ?? "Could not load leaderboard.");
          setEntries([]);
          setLoading(false);
        }
        return;
      }

      const payload = (await res.json()) as LeaderboardResponse;
      if (!cancelled) {
        setEntries(payload.entries);
        setLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [period, slug]);

  const title = useMemo(() => periodLabels[period], [period]);

  return (
    <section className="card">
      <div className="leaderboard-head">
        <h3>Leaderboard</h3>
        <span>{title}</span>
      </div>

      <div className="period-tabs" role="tablist" aria-label="Leaderboard period">
        {leaderboardPeriods.map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={period === p}
            className={period === p ? "active" : ""}
            onClick={() => setPeriod(p)}
          >
            {periodLabels[p]}
          </button>
        ))}
      </div>

      {loading ? <p className="muted">Loading leaderboard...</p> : null}
      {error ? <p className="status error">{error}</p> : null}

      {!loading && !error ? (
        entries.length > 0 ? (
          <ol className="leaderboard-list">
            {entries.map((entry) => (
              <li key={`${entry.userId}-${entry.rank}-${entry.createdAt}`}>
                <span className="rank">#{entry.rank}</span>
                <span className="name">{entry.displayName}</span>
                <span className="score">{entry.score.toLocaleString()}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">No scores yet. Be the first to post one.</p>
        )
      ) : null}
    </section>
  );
}
