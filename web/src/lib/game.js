// Small helpers for reading a game view on any screen.

export const playerById = (state, id) => state.players.find((p) => p.id === id) ?? null;

export const nameOf = (state, id) => playerById(state, id)?.name ?? 'Someone';

export function joinNames(names) {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** "Anna wins round 3", "Anna and Bob tie for round 3", or "Nobody voted in round 3". */
export function roundHeadline(state) {
  const { round } = state;
  const winners = round.submissions.filter((s) => round.winners.includes(s.id));
  if (winners.length === 0) return `Nobody voted in round ${round.number}`;
  if (winners.length === 1) return `${winners[0].name} wins round ${round.number}`;
  return `${joinNames(winners.map((w) => w.name))} tie for round ${round.number}`;
}

/** Caption-first rounds show a caption and collect photos; photo-first rounds show a photo and collect captions. */
export const isCaptionFirst = (round) => Boolean(round?.caption);

/** The meme a played card makes: its caption on the round's photo, or the round's caption on its photo. */
export function memeOf(round, submission) {
  return isCaptionFirst(round)
    ? { photo: submission?.photo ?? null, caption: round.caption }
    : { photo: round.photo, caption: submission?.text };
}

export const standings = (state) => [...state.players].sort((a, b) => b.score - a.score);

export function champions(state) {
  const sorted = standings(state);
  const top = sorted[0]?.score ?? 0;
  return top > 0 ? sorted.filter((p) => p.score === top) : [];
}

export const isHost = (state, role) => role === 'tv' || Boolean(state.me?.isVip);

/** Who may press "Next round": the host screen, the VIP, or this round's judge. */
export const canAdvance = (state, role) => isHost(state, role) || Boolean(state.me?.isJudge);

/** Deterministic small tilt per item, so cards look dealt by hand but don't jitter between renders. */
export function tiltFor(seed, range = 2) {
  let hash = 0;
  for (const char of String(seed)) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return (((hash % 1000) + 1000) % 1000) / 1000 * range * 2 - range;
}
