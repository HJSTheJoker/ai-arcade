import Link from "next/link";
import { notFound } from "next/navigation";

import { LeaderboardPanel } from "@/components/leaderboard-panel";
import { PlayShell } from "@/components/play-shell";
import { getGameBySlug } from "@/lib/games";

export default async function PlayPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const game = await getGameBySlug(slug);
  if (!game) notFound();

  return (
    <div className="stack-lg">
      <PlayShell game={game} />

      <section className="inline-actions">
        <Link href={`/games/${game.slug}`}>Game details</Link>
        <Link href="/">Back to arcade</Link>
      </section>

      <LeaderboardPanel slug={game.slug} />
    </div>
  );
}
