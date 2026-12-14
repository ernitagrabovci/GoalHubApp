/** Match result rules shared by the fixture, stats and report screens. */

export type MatchOutcome = 'F' | 'B' | 'H';

/** Win / draw / loss from the club's own goals. */
export function outcomeFromScore(scored: number, conceded: number): MatchOutcome {
  if (scored === conceded) return 'B';
  return scored > conceded ? 'F' : 'H';
}

/** "2 - 1" → { home: 2, away: 1 }; null when the string is not a score. */
export function parseScore(score: string): { home: number; away: number } | null {
  const raw = score.split('-').map((part) => part.trim());
  if (raw.length !== 2 || raw.some((part) => part === '')) return null;
  const parts = raw.map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  return { home: parts[0], away: parts[1] };
}

/** Outcome from a static "home - away" score; null when unparseable. */
export function staticOutcome(atHome: boolean, score: string): MatchOutcome | null {
  const parsed = parseScore(score);
  if (!parsed) return null;
  const scored = atHome ? parsed.home : parsed.away;
  const conceded = atHome ? parsed.away : parsed.home;
  return outcomeFromScore(scored, conceded);
}
