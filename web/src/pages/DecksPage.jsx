import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  checkPassword,
  createDeck,
  deleteDeck,
  deletePhoto,
  getDeck,
  listDecks,
  shrinkForUpload,
  updateDeck,
  uploadPhotos,
} from '../lib/api';
import { imageUrl } from '../lib/config';
import { loadDeckPassword, saveDeckPassword } from '../lib/session';
import { useSurface } from '../lib/surface';

const UPLOAD_BATCH = 4;

export default function DecksPage() {
  useSurface('manage');
  const [password, setPassword] = useState(loadDeckPassword);
  const [unlocked, setUnlocked] = useState(false);
  const [checking, setChecking] = useState(Boolean(password));
  const [lockError, setLockError] = useState(null);

  const unlock = useCallback(async (candidate) => {
    setChecking(true);
    setLockError(null);
    try {
      await checkPassword(candidate);
      saveDeckPassword(candidate);
      setPassword(candidate);
      setUnlocked(true);
    } catch (error) {
      if (error.status === 401) saveDeckPassword('');
      setLockError(error.message);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (password) unlock(password);
    // Only on first load, with the remembered password.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="manage">
      <header className="manage-bar">
        <Link to="/" className="wordmark is-small">
          Meme Night
        </Link>
        {unlocked && (
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => {
              saveDeckPassword('');
              setUnlocked(false);
              setPassword('');
            }}
          >
            Lock
          </button>
        )}
      </header>
      {unlocked ? (
        <DeckManager password={password} />
      ) : (
        <PasswordForm onSubmit={unlock} error={lockError} busy={checking} />
      )}
    </main>
  );
}

function PasswordForm({ onSubmit, error, busy }) {
  const [value, setValue] = useState('');
  return (
    <form
      className="manage-lock"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(value);
      }}
    >
      <h1 className="manage-title">Decks</h1>
      <p>Adding and removing photos needs the deck password set on the mini PC (ADMIN_PASSWORD).</p>
      <label className="field">
        <span className="field-label">Deck password</span>
        <input type="password" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="current-password" required />
      </label>
      {error && <p className="field-error">{error}</p>}
      <button type="submit" className="btn" disabled={busy || !value}>
        {busy ? 'Checking…' : 'Unlock decks'}
      </button>
    </form>
  );
}

function DeckManager({ password }) {
  const [decks, setDecks] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState(null);
  const [newName, setNewName] = useState('');

  const refresh = useCallback(async () => {
    try {
      const list = await listDecks();
      setDecks(list);
      setSelectedId((current) => (current && list.some((d) => d.id === current) ? current : list[0]?.id ?? null));
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const create = async (event) => {
    event.preventDefault();
    try {
      const deck = await createDeck(newName, password);
      setNewName('');
      await refresh();
      setSelectedId(deck.id);
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="manage-layout">
      <aside className="deck-list">
        <h1 className="manage-title">Decks</h1>
        {decks?.length === 0 && <p>No decks yet. Name your first one below.</p>}
        <ul>
          {decks?.map((deck) => (
            <li key={deck.id}>
              <button
                type="button"
                className={`deck-pick ${deck.id === selectedId ? 'is-on' : ''}`}
                onClick={() => setSelectedId(deck.id)}
              >
                {deck.cover ? <img src={imageUrl(deck.cover)} alt="" /> : <span className="deck-cover-empty" />}
                <span>
                  <strong>{deck.name}</strong>
                  <small>
                    {deck.photoCount} photos, {deck.captionCount} captions
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <form className="deck-create" onSubmit={create}>
          <label className="field">
            <span className="field-label">New deck</span>
            <input value={newName} onChange={(event) => setNewName(event.target.value)} maxLength={40} placeholder="Ski trip 2026" required />
          </label>
          <button type="submit" className="btn" disabled={!newName.trim()}>
            Create deck
          </button>
        </form>
        {error && <p className="field-error">{error}</p>}
      </aside>
      {selectedId ? (
        <DeckEditor key={selectedId} deckId={selectedId} password={password} onChanged={refresh} />
      ) : (
        <section className="deck-editor is-empty">
          <p>Create a deck, then add photos from this computer or your phone&rsquo;s camera roll.</p>
        </section>
      )}
    </div>
  );
}

function DeckEditor({ deckId, password, onChanged }) {
  const [deck, setDeck] = useState(null);
  const [error, setError] = useState(null);
  const [name, setName] = useState('');
  const [captions, setCaptions] = useState('');
  const [savedCaptions, setSavedCaptions] = useState('');
  const [progress, setProgress] = useState(null);
  const [failures, setFailures] = useState([]);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef(null);

  const load = useCallback(async () => {
    try {
      const data = await getDeck(deckId, password);
      setDeck(data);
      setName(data.name);
      const text = data.captions.join('\n');
      setCaptions(text);
      setSavedCaptions(text);
    } catch (e) {
      setError(e.message);
    }
  }, [deckId, password]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (task) => {
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(e.message);
    }
  };

  const saveName = () =>
    name.trim() && name.trim() !== deck.name &&
    run(async () => {
      setDeck(await updateDeck(deckId, { name }, password));
      onChanged();
    });

  const saveCaptions = () =>
    run(async () => {
      const updated = await updateDeck(deckId, { captions: captions.split('\n') }, password);
      setDeck(updated);
      const text = updated.captions.join('\n');
      setCaptions(text);
      setSavedCaptions(text);
      onChanged();
    });

  const upload = (fileList) =>
    run(async () => {
      const files = [...fileList].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
      if (files.length === 0) return;
      setFailures([]);
      let done = 0;
      setProgress({ done, total: files.length });
      const failed = [];
      for (let i = 0; i < files.length; i += UPLOAD_BATCH) {
        const batch = await Promise.all(files.slice(i, i + UPLOAD_BATCH).map(shrinkForUpload));
        try {
          const result = await uploadPhotos(deckId, batch, password);
          failed.push(...result.failed);
          setDeck(result.deck);
        } catch (e) {
          failed.push(...batch.map((f) => ({ name: f.name, error: e.message })));
        }
        done += batch.length;
        setProgress({ done, total: files.length });
      }
      setProgress(null);
      setFailures(failed);
      onChanged();
    });

  const removePhoto = (photoId) =>
    run(async () => {
      await deletePhoto(deckId, photoId, password);
      setDeck((current) => ({ ...current, photos: current.photos.filter((p) => p.id !== photoId) }));
      onChanged();
    });

  const removeDeck = () => {
    if (!window.confirm(`Delete "${deck.name}" and all ${deck.photos.length} of its photos from the mini PC? This can't be undone.`)) return;
    run(async () => {
      await deleteDeck(deckId, password);
      onChanged();
    });
  };

  if (!deck) {
    return <section className="deck-editor">{error ? <p className="field-error">{error}</p> : <p>Loading deck…</p>}</section>;
  }

  const captionCount = captions.split('\n').filter((line) => line.trim()).length;

  return (
    <section className="deck-editor">
      <label className="field">
        <span className="field-label">Deck name</span>
        <input
          className="deck-name"
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          onBlur={saveName}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
        />
      </label>

      <div className="deck-section">
        <h2>Photos ({deck.photos.length})</h2>
        <div
          className={`dropzone ${dragging ? 'is-dragging' : ''}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            upload(event.dataTransfer.files);
          }}
        >
          <p>Drop photos here, or</p>
          <button type="button" className="btn" onClick={() => fileInput.current?.click()} disabled={Boolean(progress)}>
            Choose photos
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(event) => {
              upload(event.target.files);
              event.target.value = '';
            }}
          />
          <p className="dropzone-hint">JPG, PNG, WebP or GIF. Big photos are shrunk before upload.</p>
          {progress && (
            <p className="upload-progress" role="status">
              Uploading {progress.done} of {progress.total}…
            </p>
          )}
        </div>
        {failures.length > 0 && (
          <ul className="upload-failures">
            {failures.map((f, i) => (
              <li key={i}>
                {f.name}: {f.error}
              </li>
            ))}
          </ul>
        )}
        <ul className="photo-grid">
          {deck.photos.map((photo) => (
            <li key={photo.id}>
              <img src={imageUrl(photo.thumb)} alt="" loading="lazy" />
              <button type="button" className="photo-remove" onClick={() => removePhoto(photo.id)} aria-label="Remove photo">
                ×
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="deck-section">
        <h2>Caption cards ({captionCount})</h2>
        <p>
          One caption per line. Used for the hands of caption cards. With &ldquo;Write your own&rdquo; you can play without any.
          A hand is 7 cards, so aim for at least 8 per player.
        </p>
        <textarea
          className="captions-input"
          value={captions}
          onChange={(event) => setCaptions(event.target.value)}
          rows={12}
          placeholder={'When you see the bill after splitting it 12 ways\nMe at 7am vs me at 7pm'}
        />
        <button type="button" className="btn" onClick={saveCaptions} disabled={captions === savedCaptions}>
          Save captions
        </button>
      </div>

      {error && <p className="field-error">{error}</p>}

      <div className="deck-section deck-danger">
        <button type="button" className="btn btn-danger" onClick={removeDeck}>
          Delete this deck
        </button>
      </div>
    </section>
  );
}
