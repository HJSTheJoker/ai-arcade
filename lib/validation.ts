type DisplayNameResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

type ScoreInputResult =
  | {
      ok: true;
      value: {
        slug: string;
        score: number;
        seed?: number;
        durationMs?: number;
      };
    }
  | { ok: false; error: string };

export function parseDisplayName(value: unknown): DisplayNameResult {
  if (typeof value !== "string") {
    return { ok: false, error: "Display name must be a string." };
  }

  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.length > 30) {
    return { ok: false, error: "Display name must be 2-30 characters." };
  }

  if (!/^[a-zA-Z0-9 _.-]+$/.test(trimmed)) {
    return { ok: false, error: "Use only letters, numbers, spaces, . _ -" };
  }

  return { ok: true, value: trimmed };
}

function asFiniteInteger(value: unknown): number | null {
  if (typeof value !== "number") return null;
  if (!Number.isFinite(value)) return null;
  if (!Number.isInteger(value)) return null;
  return value;
}

export function parseScoreInput(value: unknown): ScoreInputResult {
  if (!value || typeof value !== "object") {
    return { ok: false, error: "Invalid score payload." };
  }

  const data = value as Record<string, unknown>;
  const slug = typeof data.slug === "string" ? data.slug.trim() : "";
  if (!slug || slug.length > 80) {
    return { ok: false, error: "Slug must be 1-80 characters." };
  }

  const score = asFiniteInteger(data.score);
  if (score === null || score < 0 || score > 10_000_000) {
    return { ok: false, error: "Score must be an integer between 0 and 10,000,000." };
  }

  let seed: number | undefined;
  if (data.seed !== undefined) {
    const parsedSeed = asFiniteInteger(data.seed);
    if (parsedSeed === null) {
      return { ok: false, error: "Seed must be an integer when provided." };
    }
    seed = parsedSeed;
  }

  let durationMs: number | undefined;
  if (data.durationMs !== undefined) {
    const parsedDuration = asFiniteInteger(data.durationMs);
    if (parsedDuration === null) {
      return { ok: false, error: "durationMs must be an integer when provided." };
    }
    durationMs = parsedDuration;
  }

  if (durationMs !== undefined && (durationMs < 0 || durationMs > 86_400_000)) {
    return { ok: false, error: "durationMs must be between 0 and 86,400,000." };
  }

  return {
    ok: true,
    value: {
      slug,
      score,
      seed,
      durationMs,
    },
  };
}
