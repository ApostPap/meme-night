import { tiltFor } from '../lib/game';

/**
 * A white caption card. Renders as a radio-like button when `onSelect` is given.
 * `note` is a small line under the text ("Yours", "Anna · 2 votes").
 */
export function CaptionCard({ id, text, selected = false, disabled = false, onSelect, note, winner = false, tilt = 1.2, index = 0 }) {
  const style = { '--tilt': `${tiltFor(id ?? text, tilt)}deg`, '--i': index };
  const className = `caption-card ${selected ? 'is-selected' : ''} ${winner ? 'is-winner' : ''} ${disabled ? 'is-disabled' : ''}`;
  const body = (
    <>
      <span className="caption-text">{text}</span>
      {note && <span className="caption-note">{note}</span>}
    </>
  );

  if (!onSelect) {
    return (
      <div className={className} style={style}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={className}
      style={style}
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
    >
      {body}
    </button>
  );
}

const promptSize = (text) => (text.length > 90 ? 'is-longer' : text.length > 50 ? 'is-long' : '');

/**
 * The round's caption when each round starts with a caption: the same white card, dealt face up and large.
 * `size` is 'xl' (TV stage), 'lg' (TV sidebar) or 'md' (phone).
 */
export function PromptCard({ text, size = 'md' }) {
  return (
    <div
      className={`caption-card prompt-card size-${size} ${promptSize(text)}`}
      style={{ '--tilt': `${tiltFor(text, 1.4)}deg` }}
    >
      <span className="caption-text">{text}</span>
    </div>
  );
}

/** Face-down card for a caption that's been played but not revealed. */
export function CardBack({ index = 0 }) {
  return <div className="card-back" style={{ '--tilt': `${tiltFor(`back${index}`, 6)}deg`, '--i': index }} aria-hidden="true" />;
}
