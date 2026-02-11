import Link from "next/link";
import { notFound } from "next/navigation";

import { LeaderboardPanel } from "@/components/leaderboard-panel";
import { getGameBySlug } from "@/lib/games";

export default async function GameDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const game = await getGameBySlug(slug);
  if (!game) notFound();

  return (
    <div className="stack-lg">
      <section className="card">
        <h1>{game.title}</h1>
        <p>{game.description}</p>

        <div className="chip-row">
          <span className="chip">{game.category}</span>
          {game.tags.map((tag) => (
            <span key={tag} className="chip">
              {tag}
            </span>
          ))}
        </div>

        <div className="inline-actions">
          <Link href={`/play/${game.slug}`}>Play now</Link>
        </div>
      </section>

      <LeaderboardPanel slug={game.slug} />
    </div>
  );
}
