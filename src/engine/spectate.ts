import { newDraft, runAuto, type DraftState } from '@/engine/draft';
import { draftedStrength, generateMatch, type MatchResult } from '@/engine/matchSim';
import { seededRng } from '@/engine/rng';
import type { Role } from '@/types/run';
import type { SeasonTeam, Side } from '@/types/season';

const foe = (s: Side): Side => (s === 'blue' ? 'red' : 'blue');

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Builds game `gameIndex` (0-based) of an AI-vs-AI series whose game winners were
 * decided in advance (`order[i]` is 'a' or 'b'). Both teams draft with fearless
 * rules and the game is re-rolled until it agrees with the recorded winner. The
 * seed makes watching the same game twice show the same game.
 */
export function buildAiSeries(
  a: SeasonTeam,
  b: SeasonTeam,
  order: ('a' | 'b')[],
  seedKey: string,
  upTo = order.length - 1,
): { match: MatchResult; aSide: Side; draft: DraftState }[] {
  const rng = seededRng(hash(seedKey));
  const firstSide: Side = rng() < 0.5 ? 'blue' : 'red';
  let locked: string[] = [];
  const out: { match: MatchResult; aSide: Side; draft: DraftState }[] = [];
  for (let g = 0; g <= upTo; g++) {
    const aSide = g % 2 === 0 ? firstSide : foe(firstSide);
    const players = { [aSide]: a.players, [foe(aSide)]: b.players } as Record<Side, typeof a.players>;
    const wantWinner: Side = order[g] === 'a' ? aSide : foe(aSide);
    let best: { match: MatchResult; draft: DraftState; picks: Record<Side, string[]> } | undefined;
    for (let attempt = 0; attempt < 150; attempt++) {
      const draft = runAuto(newDraft(players, locked), null, rng);
      const champs = (s: Side) => Object.fromEntries(draft.picks[s].map((p) => [p.role, p.champion])) as Record<Role, string>;
      const team = (s: Side) => (s === aSide ? a : b);
      const strength = (s: Side) => draftedStrength(draft.players[s], champs(s), team(s).synergy);
      const blueDiff = strength('blue') - strength('red');
      const match = generateMatch(
        {
          blue: { players: draft.players.blue, champions: champs('blue') },
          red: { players: draft.players.red, champions: champs('red') },
        },
        blueDiff,
        rng,
      );
      best = { match, draft, picks: { blue: draft.picks.blue.map((p) => p.champion), red: draft.picks.red.map((p) => p.champion) } };
      if (match.winner === wantWinner) break;
    }
    const chosen = best as NonNullable<typeof best>;
    locked = [...locked, ...chosen.picks.blue, ...chosen.picks.red];
    out.push({ match: chosen.match, aSide, draft: chosen.draft });
  }
  return out;
}

export function buildAiGame(
  a: SeasonTeam,
  b: SeasonTeam,
  order: ('a' | 'b')[],
  gameIndex: number,
  seedKey: string,
): { match: MatchResult; aSide: Side; draft: DraftState } {
  const all = buildAiSeries(a, b, order, seedKey, gameIndex);
  return all[gameIndex];
}
