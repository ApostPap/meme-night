import { useEffect, useState } from 'react';
import { CaptionCard, PromptCard } from '../components/CaptionCard';
import { Countdown } from '../components/Countdown';
import { Meme } from '../components/Meme';
import { PhotoChoice } from '../components/PhotoChoice';
import { PlayerTag } from '../components/PlayerTag';
import { SettingsPanel } from '../components/SettingsPanel';
import { champions, canAdvance, isCaptionFirst, joinNames, memeOf, nameOf, playerById, roundHeadline, standings } from '../lib/game';

const CAPTION_MAX = 140;

/** The controller in each player's hand. Pure rendering from the player's game view. */
export function PhoneScreen({ state, act, onLeave }) {
  const me = playerById(state, state.me.id);
  return (
    <div className={`phone phase-${state.phase}`}>
      <header className="phone-bar">
        <span className="phone-room">{state.code}</span>
        {state.round && state.phase !== 'gameover' && <span className="phone-round">Round {state.round.number}</span>}
        {me && <PlayerTag player={me} score={state.phase === 'lobby' ? undefined : me.score} />}
      </header>
      {state.phase === 'lobby' && <PhoneLobby state={state} act={act} onLeave={onLeave} />}
      {state.phase === 'submit' && <PhoneSubmit state={state} act={act} key={`${state.round.number}-${state.round.photo?.id ?? state.round.caption}`} />}
      {state.phase === 'judging' && <PhoneJudging state={state} act={act} key={`j${state.round.number}`} />}
      {state.phase === 'result' && <PhoneResult state={state} act={act} />}
      {state.phase === 'gameover' && <PhoneGameOver state={state} act={act} onLeave={onLeave} />}
    </div>
  );
}

function PhoneLobby({ state, act, onLeave }) {
  const host = state.me.isVip;
  return (
    <main className="phone-main">
      <h1 className="phone-title">You&rsquo;re in, {state.me.name}.</h1>
      <p className="phone-lead">
        {host
          ? 'You can start the game when everyone has joined.'
          : `Waiting for ${nameOf(state, state.vipId)} or the TV to start the game.`}
      </p>
      <ul className="phone-players">
        {state.players.map((p) => (
          <li key={p.id}>
            <PlayerTag player={p} status={p.id === state.vipId ? 'host' : undefined} />
          </li>
        ))}
      </ul>
      <SettingsPanel state={state} editable={host} act={act} />
      <div className="phone-footer">
        {host && (
          <>
            {state.startProblem && <p className="start-problem">{state.startProblem}</p>}
            <button type="button" className="btn btn-block" disabled={Boolean(state.startProblem)} onClick={() => act('start')}>
              Start game
            </button>
          </>
        )}
        <button type="button" className="btn btn-quiet btn-block" onClick={onLeave}>
          Leave room
        </button>
      </div>
    </main>
  );
}

function PhotoPeek({ photo }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Meme photo={photo} maxHeight="32vh" className="phone-photo" onClick={() => setOpen(true)} label="Show the photo larger" />
      {open && (
        <div className="lightbox" role="dialog" aria-label="Photo" onClick={() => setOpen(false)}>
          <Meme photo={photo} maxHeight="85vh" />
          <button type="button" className="btn btn-quiet">Close</button>
        </div>
      )}
    </>
  );
}

/**
 * Caption-first rounds put the caption on top. Once a photo is picked, the top shows the meme it would make,
 * at a fixed height so the hand below doesn't jump.
 */
function CaptionStage({ caption, photo }) {
  return (
    <div className="caption-stage">
      {photo ? (
        <Meme photo={photo} caption={caption} maxHeight="30vh" className="is-dealt" key={photo.id} />
      ) : (
        <PromptCard text={caption} />
      )}
    </div>
  );
}

/** The top of the phone during a round: the photo to caption, or the caption to match. */
function RoundStage({ round, picked = null }) {
  return isCaptionFirst(round) ? <CaptionStage caption={round.caption} photo={picked} /> : <PhotoPeek photo={round.photo} />;
}

function PhoneSubmit({ state, act }) {
  const { round, me } = state;
  const [choice, setChoice] = useState(null); // { card } | { write: true }
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const judge = playerById(state, round.judgeId);
  const captionFirst = isCaptionFirst(round);
  const card = captionFirst ? 'photo' : 'caption';

  if (me.isJudge) {
    return (
      <main className="phone-main">
        <RoundStage round={round} />
        <h1 className="phone-title">You&rsquo;re the judge.</h1>
        <p className="phone-lead">
          {captionFirst ? 'Photos' : 'Captions'} are coming in: {round.submittedCount} played
          {round.waitingOn > 0 ? `, ${round.waitingOn} to go` : ''}.{' '}
          {captionFirst ? 'You’ll pick the one that fits best.' : 'You’ll pick the funniest.'}
        </p>
        <Countdown deadline={round.deadline} className="phone-countdown" />
        <div className="phone-footer">
          <button type="button" className="btn btn-quiet btn-block" onClick={() => act('skip')}>
            {captionFirst ? 'Skip this caption' : 'Skip this photo'}
          </button>
        </div>
      </main>
    );
  }

  if (me.submissionId) {
    return (
      <main className="phone-main">
        <RoundStage round={round} />
        <h1 className="phone-title">Played.</h1>
        <p className="phone-lead">
          {round.waitingOn > 0
            ? `Waiting for ${round.waitingOn} more ${card}${round.waitingOn === 1 ? '' : 's'}.`
            : `Revealing the ${card}s.`}
        </p>
        <Countdown deadline={round.deadline} className="phone-countdown" />
      </main>
    );
  }

  const send = async () => {
    if (!choice || sending) return;
    setSending(true);
    const payload = choice.write ? { text: draft } : { card: choice.card };
    const result = await act('submit', payload);
    if (!result.ok) setSending(false);
  };
  const ready = choice && (!choice.write || draft.trim().length > 0);

  if (captionFirst) {
    const picked = me.hand.find((c) => c.card === choice?.card)?.photo ?? null;
    return (
      <main className="phone-main">
        <RoundStage round={round} picked={picked} />
        <div className="phone-row">
          <h1 className="phone-title">Pick a photo</h1>
          <Countdown deadline={round.deadline} className="phone-countdown" />
        </div>
        <p className="phone-lead">
          {me.hand.length === 0
            ? 'You’re out of photos this round.'
            : judge
              ? `The one that fits the caption best. ${judge.name} is judging.`
              : 'The one that fits the caption best.'}
        </p>
        <div className="hand photo-hand" role="group" aria-label="Your photos">
          {me.hand.map((c, i) => (
            <PhotoChoice
              key={c.card}
              photo={c.photo}
              maxHeight="11rem"
              index={i}
              tilt={0.8}
              selected={choice?.card === c.card}
              onSelect={() => setChoice({ card: c.card })}
            />
          ))}
        </div>
        <div className="phone-footer is-sticky">
          <button type="button" className="btn btn-block" disabled={!ready || sending} onClick={send}>
            {sending ? 'Playing…' : 'Play this photo'}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="phone-main">
      <PhotoPeek photo={round.photo} />
      <div className="phone-row">
        <h1 className="phone-title">{me.hand.length ? 'Pick a caption' : 'Write a caption'}</h1>
        <Countdown deadline={round.deadline} className="phone-countdown" />
      </div>
      {judge && <p className="phone-lead">{judge.name} is judging this one.</p>}

      <div className="hand" role="group" aria-label="Your caption cards">
        {me.hand.map((card, i) => (
          <CaptionCard
            key={card.card}
            id={card.card}
            text={card.text}
            index={i}
            tilt={0.6}
            selected={choice?.card === card.card}
            onSelect={() => setChoice({ card: card.card })}
          />
        ))}
        {me.canWrite && (
          <WriteCard
            active={Boolean(choice?.write)}
            value={draft}
            onFocus={() => setChoice({ write: true })}
            onChange={(text) => {
              setDraft(text);
              setChoice({ write: true });
            }}
            autoFocus={me.hand.length === 0}
          />
        )}
      </div>

      <div className="phone-footer is-sticky">
        <button type="button" className="btn btn-block" disabled={!ready || sending} onClick={send}>
          {sending ? 'Playing…' : choice?.write ? 'Play my caption' : 'Play this card'}
        </button>
      </div>
    </main>
  );
}

function WriteCard({ active, value, onChange, onFocus, autoFocus }) {
  return (
    <label className={`caption-card write-card ${active ? 'is-selected' : ''}`} style={{ '--tilt': '-0.4deg' }}>
      <span className="write-label">Write your own</span>
      <textarea
        value={value}
        maxLength={CAPTION_MAX}
        rows={3}
        placeholder="When you…"
        onFocus={onFocus}
        onChange={(event) => onChange(event.target.value)}
        autoFocus={autoFocus}
        enterKeyHint="done"
      />
      <span className="write-count" aria-live="polite">
        {value.length > CAPTION_MAX - 30 ? `${CAPTION_MAX - value.length} left` : ''}
      </span>
    </label>
  );
}

function PhoneJudging({ state, act }) {
  const { round, me } = state;
  const voting = state.settings.judging === 'vote';
  const judge = playerById(state, round.judgeId);
  const hostFallback = !voting && me.isVip && (!judge || !judge.connected);
  const choosing = voting ? !me.votedFor : me.isJudge || hostFallback;
  const [selected, setSelected] = useState(null);
  const [sending, setSending] = useState(false);
  const captionFirst = isCaptionFirst(round);
  const card = captionFirst ? 'photo' : 'caption';

  useEffect(() => setSelected(null), [round.submissions.length]);

  const send = async () => {
    if (!selected || sending) return;
    setSending(true);
    const result = await act(voting ? 'vote' : 'pick', { submissionId: selected });
    if (!result.ok) setSending(false);
  };

  let title;
  let lead;
  if (voting && me.votedFor) {
    title = 'Vote in.';
    const left = round.votersExpected - round.votesIn;
    lead = left > 0 ? `Waiting for ${left} more vote${left === 1 ? '' : 's'}.` : 'Counting votes.';
  } else if (voting) {
    title = 'Vote for the funniest';
    lead = "You can't vote for your own.";
  } else if (choosing) {
    title = 'Pick the funniest';
    lead = hostFallback ? `${judge?.name ?? 'The judge'} left, so you're picking this round.` : `Tap a ${card}, then confirm.`;
  } else {
    title = `${judge?.name ?? 'The judge'} is picking.`;
    lead = `These are the ${card}s in play.`;
  }

  if (captionFirst) {
    const focus = selected ?? me.votedFor;
    const picked = round.submissions.find((s) => s.id === focus)?.photo ?? null;
    return (
      <main className="phone-main">
        <RoundStage round={round} picked={picked} />
        <div className="phone-row">
          <h1 className="phone-title">{title}</h1>
          <Countdown deadline={round.deadline} className="phone-countdown" />
        </div>
        <p className="phone-lead">{lead}</p>
        <div className="hand photo-hand" role="group" aria-label="Photos in play">
          {round.submissions.map((s, i) => {
            const mine = s.id === me.submissionId;
            return (
              <PhotoChoice
                key={s.id}
                photo={s.photo}
                maxHeight="11rem"
                index={i}
                tilt={0.8}
                note={mine ? 'Yours' : me.votedFor === s.id ? 'Your vote' : undefined}
                selected={selected === s.id || me.votedFor === s.id}
                disabled={choosing && voting && mine}
                onSelect={choosing ? () => setSelected(s.id) : undefined}
              />
            );
          })}
        </div>
        {choosing && (
          <div className="phone-footer is-sticky">
            <button type="button" className="btn btn-block" disabled={!selected || sending} onClick={send}>
              {voting ? 'Vote for this one' : 'This one wins'}
            </button>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="phone-main">
      <PhotoPeek photo={round.photo} />
      <div className="phone-row">
        <h1 className="phone-title">{title}</h1>
        <Countdown deadline={round.deadline} className="phone-countdown" />
      </div>
      <p className="phone-lead">{lead}</p>
      <div className="hand" role="group" aria-label="Captions in play">
        {round.submissions.map((s, i) => {
          const mine = s.id === me.submissionId;
          return (
            <CaptionCard
              key={s.id}
              id={s.id}
              text={s.text}
              index={i}
              tilt={0.6}
              note={mine ? 'Yours' : me.votedFor === s.id ? 'Your vote' : undefined}
              selected={selected === s.id || me.votedFor === s.id}
              disabled={choosing && voting && mine}
              onSelect={choosing ? () => setSelected(s.id) : undefined}
            />
          );
        })}
      </div>
      {choosing && (
        <div className="phone-footer is-sticky">
          <button type="button" className="btn btn-block" disabled={!selected || sending} onClick={send}>
            {voting ? 'Vote for this one' : 'This one wins'}
          </button>
        </div>
      )}
    </main>
  );
}

function PhoneResult({ state, act }) {
  const { round, me } = state;
  const winners = round.submissions.filter((s) => round.winners.includes(s.id));
  const iWon = winners.some((w) => w.playerId === me.id);
  const top = memeOf(round, winners[0]);
  return (
    <main className="phone-main">
      {top.photo ? (
        <Meme photo={top.photo} caption={top.caption} maxHeight="45vh" className="is-winner" />
      ) : (
        <PromptCard text={round.caption} />
      )}
      <h1 className="phone-title">{iWon ? 'You win this round.' : roundHeadline(state)}</h1>
      {winners.length > 1 && !isCaptionFirst(round) && <p className="phone-lead">Tied captions: {winners.slice(1).map((w) => `“${w.text}”`).join(', ')}</p>}
      <MiniScores state={state} />
      <div className="phone-footer">
        {canAdvance(state, 'player') ? (
          <button type="button" className="btn btn-block" onClick={() => act('next')}>
            Next round
          </button>
        ) : (
          <p className="phone-lead">The judge or host starts the next round.</p>
        )}
      </div>
    </main>
  );
}

function MiniScores({ state }) {
  return (
    <ol className="mini-scores">
      {standings(state).map((p) => (
        <li key={p.id} className={p.id === state.me.id ? 'is-me' : ''}>
          <PlayerTag player={p} />
          <span className="score">{p.score}</span>
        </li>
      ))}
    </ol>
  );
}

function PhoneGameOver({ state, act, onLeave }) {
  const winners = champions(state);
  const iWon = winners.some((w) => w.id === state.me.id);
  return (
    <main className="phone-main">
      <h1 className="phone-title">
        {iWon ? 'You win!' : winners.length ? `${joinNames(winners.map((w) => w.name))} won.` : 'Game over.'}
      </h1>
      <MiniScores state={state} />
      <div className="phone-footer">
        {state.me.isVip && (
          <button type="button" className="btn btn-block" onClick={() => act('lobby')}>
            Play again
          </button>
        )}
        <button type="button" className="btn btn-quiet btn-block" onClick={onLeave}>
          Leave room
        </button>
      </div>
    </main>
  );
}
