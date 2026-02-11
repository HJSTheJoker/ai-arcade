export type LeaderboardPeriod =
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly"
  | "all_time"
  | "personal_best";

export type GameManifest = {
  slug: string;
  title: string;
  description: string;
  category: string;
  embedPath: string;
  tags: string[];
  supportsLeaderboard: boolean;
  supportsGuest: boolean;
  version: string;
  thumbnailPath?: string;
};

export type ArcadeBridgeReady = {
  type: "arcade:ready";
  slug: string;
  version: string;
};

export type ArcadeBridgeScore = {
  type: "arcade:score";
  slug: string;
  score: number;
  seed?: number;
  timestamp?: string;
};

export type ArcadeBridgeGameOver = {
  type: "arcade:gameover";
  slug: string;
  finalScore: number;
  runId?: string;
  seed?: number;
  timestamp?: string;
};

export type ArcadeBridgeMessage = ArcadeBridgeReady | ArcadeBridgeScore | ArcadeBridgeGameOver;

export type LeaderboardEntry = {
  rank: number;
  score: number;
  displayName: string;
  userId: string;
  createdAt: string;
};

export const leaderboardPeriods: LeaderboardPeriod[] = [
  "daily",
  "weekly",
  "monthly",
  "yearly",
  "all_time",
  "personal_best",
];
