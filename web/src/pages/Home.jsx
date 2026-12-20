import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CaptionCard } from '../components/CaptionCard';

const SAMPLE_CAPTIONS = [
  { id: 'a', text: 'When the group chat goes quiet right after your joke' },
  { id: 'b', text: 'Me pretending I didn’t see the dishes' },
  { id: 'c', text: 'That face when someone says “one more round” at 2am' },
];

export default function Home() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');

  return (
    <main className="home">
      <section className="home-hero">
        <h1 className="wordmark is-hero">Meme Night</h1>
        <p className="home-lead">
          Caption your own photos with friends. One screen shows the photo, everyone plays from their phone, and the
          funniest caption wins the card.
        </p>
        <div className="home-fan" aria-hidden="true">
          {SAMPLE_CAPTIONS.map((c, i) => (
            <CaptionCard key={c.id} id={c.id} text={c.text} index={i} tilt={4} />
          ))}
        </div>
      </section>

      <section className="home-actions">
        <div className="home-action">
          <h2>On the TV or laptop</h2>
          <p>Opens a room with a code and a QR for everyone to join.</p>
          <Link className="btn btn-big" to="/tv">
            Host a game
          </Link>
        </div>
        <form
          className="home-action"
          onSubmit={(event) => {
            event.preventDefault();
            navigate(`/play?room=${code}`);
          }}
        >
          <h2>On your phone</h2>
          <label className="field">
            <span className="field-label">Room code from the TV</span>
            <input
              className="code-input"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 4))}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck="false"
              placeholder="ABCD"
            />
          </label>
          <button type="submit" className="btn btn-big" disabled={code.length !== 4}>
            Join game
          </button>
        </form>
        <p className="home-decks">
          Photos and captions live in decks. <Link to="/deck">Manage decks</Link>
        </p>
      </section>
    </main>
  );
}
