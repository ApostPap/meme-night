import { tiltFor } from '../lib/game';
import { Meme } from './Meme';

/**
 * A photo played like a card: picked from a hand, or judged against the others.
 * Renders as a radio-like button when `onSelect` is given. `note` is a small tag under the print ("Yours", "Anna, 2 votes").
 */
export function PhotoChoice({ photo, caption, maxHeight = '12rem', selected = false, disabled = false, onSelect, note, winner = false, index = 0, tilt = 1.2, label }) {
  // The print's size travels up to the wrapper too, so rows of photos can size themselves in a flex or grid layout.
  const style = {
    '--tilt': `${tiltFor(photo.id, tilt)}deg`,
    '--i': index,
    '--ratio': photo.w && photo.h ? photo.w / photo.h : 4 / 3,
    '--max-h': maxHeight,
  };
  const className = `photo-choice ${selected ? 'is-selected' : ''} ${winner ? 'is-winner' : ''} ${disabled ? 'is-disabled' : ''}`;
  const body = (
    <>
      <Meme as="span" photo={photo} caption={caption} maxHeight={maxHeight} />
      {note && <span className="photo-note">{note}</span>}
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
      aria-label={label ?? `Photo ${index + 1}`}
    >
      {body}
    </button>
  );
}
