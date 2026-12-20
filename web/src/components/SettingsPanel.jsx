import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listDecks } from '../lib/api';

/** Every game setting. `options` may depend on the other settings; `hidden` drops a choice that doesn't apply. */
const CHOICES = [
  {
    key: 'prompt',
    legend: 'Each round starts with',
    options: () => [
      ['photo', 'A photo: play a caption'],
      ['caption', 'A caption: play a photo'],
    ],
  },
  {
    key: 'mode',
    legend: 'Captions',
    hidden: (settings) => settings.prompt === 'caption',
    options: () => [
      ['both', 'Cards or write your own'],
      ['cards', 'Caption cards only'],
      ['write', 'Write your own'],
    ],
  },
  {
    key: 'judging',
    legend: 'Who picks the winner',
    options: () => [
      ['judge', 'A judge, taking turns'],
      ['vote', 'Everyone votes'],
    ],
  },
  {
    key: 'pointsToWin',
    legend: 'Play to',
    options: (settings) => [
      [3, '3 points'],
      [5, '5'],
      [7, '7'],
      [10, '10'],
      [0, settings.prompt === 'caption' ? 'Last caption' : 'Last photo'],
    ],
  },
  {
    key: 'submitSeconds',
    legend: 'Timer',
    options: () => [
      [0, 'Off'],
      [30, '30 s'],
      [45, '45 s'],
      [60, '60 s'],
      [90, '90 s'],
      [120, '2 min'],
    ],
  },
];

const choicesFor = (settings) =>
  CHOICES.filter((choice) => !choice.hidden?.(settings)).map((choice) => ({ ...choice, options: choice.options(settings) }));

const DECK_REFRESH_MS = 30 * 1000;

/**
 * The deck list, kept fresh. A TV app can sit in the lobby for hours and never gets window focus
 * events, so this also reloads when the page becomes visible, on a timer, and whenever the room
 * points at a deck the list doesn't know yet (e.g. one added since the TV started).
 */
function useDecks(currentDeckId) {
  const [decks, setDecks] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(
    () =>
      listDecks()
        .then((list) => {
          setDecks(list);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [],
  );

  useEffect(() => {
    load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(load, DECK_REFRESH_MS);
    return () => {
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    if (currentDeckId && decks && !decks.some((d) => d.id === currentDeckId)) load();
  }, [currentDeckId, decks, load]);

  return { decks, error };
}

const deckLine = (deck) =>
  `${deck.photoCount} photo${deck.photoCount === 1 ? '' : 's'}, ${deck.captionCount} caption${deck.captionCount === 1 ? '' : 's'}`;

export function SettingsPanel({ state, editable, act }) {
  const { settings } = state;
  const { decks, error } = useDecks(settings.deckId);
  const change = (key, value) => act('settings', { settings: { [key]: value } });
  const choices = choicesFor(settings);
  // The room's own deck always appears, even before a refreshed list arrives.
  const known = decks ?? [];
  const options = state.deck && !known.some((d) => d.id === state.deck.id) ? [state.deck, ...known] : known;

  if (!editable) {
    return (
      <dl className="settings-summary">
        <div>
          <dt>Deck</dt>
          <dd>{state.deck ? `${state.deck.name} (${deckLine(state.deck)})` : 'None chosen yet'}</dd>
        </div>
        {choices.map((choice) => (
          <div key={choice.key}>
            <dt>{choice.legend}</dt>
            <dd>{choice.options.find(([value]) => value === settings[choice.key])?.[1]}</dd>
          </div>
        ))}
      </dl>
    );
  }

  return (
    <div className="settings">
      <label className="field">
        <span className="field-label">Deck</span>
        {decks && options.length === 0 ? (
          <span className="field-empty">
            No decks yet. <Link to="/deck">Add photos on the decks page</Link>, then come back.
          </span>
        ) : (
          <select
            value={settings.deckId ?? ''}
            onChange={(event) => change('deckId', event.target.value)}
            disabled={options.length === 0}
          >
            {!settings.deckId && <option value="">Choose a deck</option>}
            {options.map((deck) => (
              <option key={deck.id} value={deck.id}>
                {deck.name}: {deckLine(deck)}
              </option>
            ))}
          </select>
        )}
        {error && <span className="field-error">{error}</span>}
      </label>

      {choices.map((choice) => (
        <fieldset key={choice.key} className="segmented">
          <legend className="field-label">{choice.legend}</legend>
          <div className="segmented-options">
            {choice.options.map(([value, label]) => (
              <label key={String(value)} className={settings[choice.key] === value ? 'is-on' : ''}>
                <input
                  type="radio"
                  name={choice.key}
                  checked={settings[choice.key] === value}
                  onChange={() => change(choice.key, value)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
