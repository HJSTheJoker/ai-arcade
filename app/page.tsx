import Link from "next/link";

import { ProfilePanel } from "@/components/profile-panel";
import { getAllGames } from "@/lib/games";

export default async function HomePage() {
  const games = await getAllGames();

  return (
    <div className="stack-lg">
      <section className="hero">
        <h1>AI Arcade</h1>
        <p>
          Play mobile/desktop friendly games, track scores, and keep shipping new titles by dropping
          static game folders into the catalog.
        </p>
      </section>

      <ProfilePanel />

      <section className="stack-md">
        <div className="section-head">
          <h2>Games</h2>
          <p>{games.length} live</p>
        </div>

        <div className="game-grid">
          {games.map((game) => (
            <article key={game.slug} className="card game-card">
              <div>
                <h3>{game.title}</h3>
                <p className="muted">{game.description}</p>
              </div>
              <div className="chip-row">
                <span className="chip">{game.category}</span>
                {game.supportsLeaderboard ? <span className="chip">Leaderboard</span> : null}
                {game.supportsGuest ? <span className="chip">Guest</span> : null}
              </div>
              <div className="inline-actions">
                <Link href={`/play/${game.slug}`}>Play</Link>
                <Link href={`/games/${game.slug}`}>Details</Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
