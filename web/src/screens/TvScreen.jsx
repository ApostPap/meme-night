import { useEffect, useState } from 'react';
import { CaptionCard, CardBack, PromptCard } from '../components/CaptionCard';
import { Countdown } from '../components/Countdown';
import { Meme } from '../components/Meme';
import { PhotoChoice } from '../components/PhotoChoice';
import { PlayerTag } from '../components/PlayerTag';
import { QrCode } from '../components/QrCode';
import { SettingsPanel } from '../components/SettingsPanel';
import { APP_NAME } from '../lib/config';
import { champions, isCaptionFirst, joinNames, memeOf, nameOf, playerById, roundHeadline, standings } from '../lib/game';

/**
 * The shared screen: TV, projector or laptop. Pure rendering from the game view.
 * role is 'tv' (hosts the room, can press buttons) or 'watch' (an extra read-only screen).
 */
export function TvScreen({ state, role = 'tv', act, joinUrl, joinLabel, onNewRoom }) {
  const controls = role === 'tv';
  const props = { state, controls, act };
  return (
    <div className={`tv phase-${state.phase}`}>
      {state.phase === 'lobby' && <TvLobby {...props} joinUrl={joinUrl} joinLabel={joinLabel} />}
      {state.phase === 'submit' && <TvSubmit {...props} />}
      {state.phase === 'judging' && <TvJudging {...props} />}
      {state.phase === 'result' && <TvResult {...props} />}
      {state.phase === 'gameover' && <TvGameOver {...props} onNewRoom={onNewRoom} />}
      {state.phase !== 'lobby' && <JoinStrip state={state} joinLabel={joinLabel} />}
    </div>
  );
}

function TvLobby({ state, controls, act, joinUrl, joinLabel }) {
  const connected = state.players.filter((p) => p.connected).length;
  return (
    <main className="tv-lobby">
      <section className="tv-join">
        <h1 className="wordmark">{APP_NAME}</h1>
        <div className="join-block">
          <QrCode value={joinUrl} className="join-qr" />
          <div>
            <p className="join-how">
              Scan the code, or go to <strong>{joinLabel}</strong> on your phone and enter
            </p>
            <p className="room-code" aria-label={`Room code ${state.code.split('').join(' ')}`}>
              {state.code.split('').map((letter, i) => (
                <span key={i} style={{ '--tilt': `${[-4, 3, -2, 5][i]}deg` }}>
                  {letter}
                </span>
              ))}
            </p>
          </div>
        </div>

        <h2 className="tv-heading">
          {state.players.length === 0 ? 'Nobody here yet' : `${state.players.length} in the room`}
        </h2>
        <ul className="lobby-players">
          {state.players.map((player) => (
            <li key={player.id}>
              <PlayerTag
                player={player}
                size="lg"
                status={player.id === state.vipId ? 'host' : undefined}
                onRemove={controls ? () => act('kick', { playerId: player.id }) : undefined}
              />
            </li>
          ))}
        </ul>
        {connected > 0 && (
          <p className="tv-hint">{nameOf(state, state.vipId)} can also change settings and start the game from their phone.</p>
        )}
      </section>

      <section className="tv-setup">
        <h2 className="tv-heading">Game settings</h2>
        <SettingsPanel state={state} editable={controls} act={act} />
        {controls && (
          <div className="start-row">
            <button type="button" className="btn btn-big" disabled={Boolean(state.startProblem)} onClick={() => act('start')}>
              Start game
            </button>
            {state.startProblem && <p className="start-problem">{state.startProblem}</p>}
          </div>
        )}
      </section>
    </main>
  );
}

function RoundSidebar({ state, prompt = null, children }) {
  const { round } = state;
  const judge = round.judgeId ? playerById(state, round.judgeId) : null;
  return (
    <aside className="tv-side">
      <div className="round-meta">
        <span className="round-number">Round {round.number}</span>
        <Countdown deadline={round.deadline} className="tv-countdown" />
      </div>
      {prompt}
      {judge && (
        <p className="judge-line">
          <span className="judge-badge">Judge</span> {judge.name}
          {!judge.connected && <span className="judge-away"> (away)</span>}
        </p>
      )}
      {children}
    </aside>
  );
}

function TvSubmit({ state, controls, act }) {
  const { round } = state;
  const captionFirst = isCaptionFirst(round);
  const card = captionFirst ? 'photo' : 'caption';
  const waiting = state.players.filter(
    (p) => p.connected && !p.submitted && p.id !== round.judgeId,
  );
  return (
    <main className={`tv-round ${captionFirst ? 'is-caption-first' : ''}`}>
      <div className="tv-stage">
        {captionFirst ? (
          <div className="prompt-deal" key={round.caption}>
            <PromptCard text={round.caption} size="xl" />
          </div>
        ) : (
          <Meme photo={round.photo} maxHeight="calc(100vh - 9rem)" className="is-dealt" key={round.photo.id} />
        )}
      </div>
      <RoundSidebar state={state}>
        <p className="side-lead">
          {captionFirst
            ? round.judgeId
              ? 'Pick the photo that fits this caption best.'
              : 'Everyone picks the photo that fits this caption best.'
            : round.judgeId
              ? 'Play a caption on your phone.'
              : 'Everyone plays a caption on their phone.'}
        </p>
        <div className="played-pile" aria-label={`${round.submittedCount} ${card}s played`}>
          {Array.from({ length: round.submittedCount }, (_, i) => (
            <CardBack key={i} index={i} />
          ))}
        </div>
        <p className="side-count">
          {round.submittedCount} played
          {round.waitingOn > 0 && <>, waiting for {joinNames(waiting.map((p) => p.name)) || `${round.waitingOn} more`}</>}
        </p>
        {round.deadline === null && round.submittedCount === 0 && state.settings.submitSeconds > 0 && (
          <p className="side-note">
            {captionFirst
              ? 'Time ran out with no photos. Skip the caption to try another.'
              : 'Time ran out with no captions. Skip the photo to try another.'}
          </p>
        )}
        {controls && (
          <div className="side-actions">
            <button type="button" className="btn btn-quiet" onClick={() => act('skip')}>
              {captionFirst ? 'Skip this caption' : 'Skip this photo'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => act('end')}>
              End game
            </button>
          </div>
        )}
      </RoundSidebar>
    </main>
  );
}

const REVEAL_STEP_MS = 600;

/**
 * Deals captions onto the TV one at a time. Driven from JS rather than CSS delays, so a TV
 * browser that skips or stalls CSS animations still shows every caption.
 */
function useStaggeredCount(total, key) {
  // Skip the show when motion is unwanted, or when the tab is hidden (e.g. casting from a background tab).
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.hidden;
  const [shown, setShown] = useState(reduced ? total : 0);
  useEffect(() => {
    if (reduced) {
      setShown(total);
      return undefined;
    }
    setShown((current) => Math.min(current, total));
    const timer = setInterval(() => {
      setShown((current) => {
        if (current >= total) clearInterval(timer);
        return Math.min(total, current + 1);
      });
    }, REVEAL_STEP_MS);
    return () => clearInterval(timer);
  }, [total, key, reduced]);
  return shown;
}

/** How tall each played photo can be on the TV, so up to 11 of them fit beside the caption. */
function revealHeight(count) {
  if (count <= 2) return '42vh';
  if (count <= 4) return '33vh';
  if (count <= 6) return '26vh';
  if (count <= 9) return '21vh';
  return '17vh';
}

function TvJudging({ state, controls, act }) {
  const { round } = state;
  const voting = state.settings.judging === 'vote';
  const judge = round.judgeId ? playerById(state, round.judgeId) : null;
  const hostPicks = controls && !voting && (!judge || !judge.connected);
  const shown = useStaggeredCount(round.submissions.length, round.number);
  const lead = voting
    ? `Vote on your phones. ${round.votesIn} of ${round.votersExpected} in.`
    : hostPicks
      ? `${judge?.name ?? 'The judge'} left. Pick the winner here.`
      : `${judge.name} is picking the winner.`;

  if (isCaptionFirst(round)) {
    const count = round.submissions.length;
    return (
      <main className="tv-round is-judging is-caption-first">
        <RoundSidebar state={state} prompt={<PromptCard text={round.caption} size="lg" />}>
          <p className="side-lead">{lead}</p>
        </RoundSidebar>
        <div className="photo-reveal">
          {round.submissions.slice(0, shown).map((submission, i) => (
            <PhotoChoice
              key={submission.id}
              photo={submission.photo}
              maxHeight={revealHeight(count)}
              index={i}
              tilt={1.6}
              onSelect={hostPicks ? () => act('pick', { submissionId: submission.id }) : undefined}
            />
          ))}
        </div>
      </main>
    );
  }

  return (
    <main className="tv-round is-judging">
      <div className="tv-stage">
        <Meme photo={round.photo} maxHeight="calc(100vh - 9rem)" />
      </div>
      <RoundSidebar state={state}>
        <p className="side-lead">{lead}</p>
        <div className={`reveal count-${Math.min(round.submissions.length, 8)}`}>
          {round.submissions.slice(0, shown).map((submission, i) => (
            <CaptionCard
              key={submission.id}
              id={submission.id}
              text={submission.text}
              index={i}
              tilt={1.6}
              onSelect={hostPicks ? () => act('pick', { submissionId: submission.id }) : undefined}
            />
          ))}
        </div>
      </RoundSidebar>
    </main>
  );
}

function TvResult({ state, controls, act }) {
  const { round } = state;
  const captionFirst = isCaptionFirst(round);
  const winners = round.submissions.filter((s) => round.winners.includes(s.id));
  const others = round.submissions.filter((s) => !round.winners.includes(s.id));
  const voting = state.settings.judging === 'vote';
  const top = memeOf(round, winners[0]);
  const playedBy = (s) => (voting ? `${s.name}, ${s.votes} vote${s.votes === 1 ? '' : 's'}` : s.name);
  return (
    <main className="tv-result">
      <div className="result-stage">
        {top.photo ? (
          <Meme photo={top.photo} caption={top.caption} maxHeight="calc(100vh - 12rem)" className="is-winner" />
        ) : (
          <PromptCard text={round.caption} size="xl" />
        )}
        <h1 className="result-headline">{roundHeadline(state)}</h1>
      </div>
      <aside className="tv-side">
        {winners.length > 1 &&
          (captionFirst ? (
            <div className="result-photos">
              {winners.slice(1).map((s) => (
                <PhotoChoice key={s.id} photo={s.photo} caption={round.caption} maxHeight="10rem" winner note={playedBy(s)} />
              ))}
            </div>
          ) : (
            <div className="result-others">
              {winners.slice(1).map((s) => (
                <CaptionCard key={s.id} id={s.id} text={s.text} winner note={`${s.name}${voting ? `, ${s.votes} votes` : ''}`} />
              ))}
            </div>
          ))}
        {others.length > 0 && (
          <>
            <h2 className="tv-heading">Also played</h2>
            {captionFirst ? (
              <div className="result-photos">
                {others.map((s) => (
                  <PhotoChoice key={s.id} photo={s.photo} maxHeight={others.length > 6 ? '4.6rem' : '6.4rem'} note={playedBy(s)} />
                ))}
              </div>
            ) : (
              <div className="result-others">
                {others.map((s) => (
                  <CaptionCard key={s.id} id={s.id} text={s.text} note={playedBy(s)} />
                ))}
              </div>
            )}
          </>
        )}
        <Scoreboard state={state} />
        {controls && (
          <div className="side-actions">
            <button type="button" className="btn" onClick={() => act('next')}>
              Next round
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => act('end')}>
              End game
            </button>
          </div>
        )}
      </aside>
    </main>
  );
}

function Scoreboard({ state }) {
  const target = state.settings.pointsToWin;
  return (
    <section className="scoreboard" aria-label="Scores">
      <h2 className="tv-heading">{target ? `First to ${target}` : 'Scores'}</h2>
      <ol>
        {standings(state).map((player) => (
          <li key={player.id}>
            <PlayerTag player={player} />
            <span className="score-bar" style={{ '--share': target ? Math.min(1, player.score / target) : 0 }} />
            <span className="score">{player.score}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const END_REASONS = {
  points: null,
  photos: 'That was the last photo in the deck.',
  captions: 'That was the last caption in the deck.',
  ended: 'The host ended the game.',
};

function TvGameOver({ state, controls, act, onNewRoom }) {
  const winners = champions(state);
  return (
    <main className="tv-gameover">
      <section className="gameover-head">
        <h1 className="gameover-title">
          {winners.length === 0
            ? 'Nobody scored'
            : winners.length === 1
              ? `${winners[0].name} wins`
              : `${joinNames(winners.map((w) => w.name))} share the win`}
        </h1>
        {END_REASONS[state.endReason] && <p className="tv-hint">{END_REASONS[state.endReason]}</p>}
        <Scoreboard state={state} />
        {controls && (
          <div className="side-actions">
            <button type="button" className="btn btn-big" onClick={() => act('lobby')}>
              Play again
            </button>
            <button type="button" className="btn btn-quiet" onClick={onNewRoom}>
              New room
            </button>
          </div>
        )}
      </section>
      {state.history.length > 0 && (
        <section className="best-of" aria-label="Winning memes">
          <h2 className="tv-heading">Tonight&rsquo;s winners</h2>
          <div className="best-of-grid">
            {state.history.map((entry) => (
              <figure key={`${entry.round}-${entry.photo.id}`} className="best-of-item">
                <Meme photo={entry.photo} caption={entry.captions[0].text} maxHeight="34vh" />
                <figcaption>
                  {joinNames(entry.captions.map((c) => c.name))}, round {entry.round}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function JoinStrip({ state, joinLabel }) {
  return (
    <footer className="join-strip">
      Join at <strong>{joinLabel}</strong> with code <strong className="join-strip-code">{state.code}</strong>
    </footer>
  );
}
