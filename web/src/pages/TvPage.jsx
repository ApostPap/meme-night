import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ConnectionNotice, Notice, useNotice } from '../components/Notice';
import { emit, getSocket, useConnection } from '../lib/socket';
import { clearSession, loadSession, saveSession } from '../lib/session';
import { TvScreen } from '../screens/TvScreen';
import { IN_TV_APP, useRemoteNavigation } from '../lib/remote';
import { useSurface } from '../lib/surface';

export default function TvPage() {
  useSurface('tv');
  useRemoteNavigation();
  const [params] = useSearchParams();
  const watchCode = params.get('watch');
  const [state, setState] = useState(null);
  const [fatal, setFatal] = useState(null);
  const [notice, showNotice] = useNotice();
  const connection = useConnection();
  const establishing = useRef(false);

  const createRoom = useCallback(async () => {
    const created = await emit('tv:create');
    if (!created.ok) return setFatal(created.error);
    saveSession('tv', { code: created.code, hostToken: created.hostToken });
    setFatal(null);
    setState(created.state);
  }, []);

  useEffect(() => {
    const socket = getSocket();
    // Runs on first load and again after every reconnect, so the screen always re-attaches.
    const establish = async () => {
      if (establishing.current) return;
      establishing.current = true;
      try {
        if (watchCode) {
          const watched = await emit('tv:watch', { code: watchCode });
          if (watched.ok) setState(watched.state);
          else setFatal(watched.error);
          return;
        }
        const saved = loadSession('tv');
        if (saved) {
          const resumed = await emit('tv:resume', saved);
          if (resumed.ok) return setState(resumed.state);
          clearSession('tv');
        }
        await createRoom();
      } finally {
        establishing.current = false;
      }
    };
    socket.on('state', setState);
    socket.on('connect', establish);
    if (socket.connected) establish();
    return () => {
      socket.off('state', setState);
      socket.off('connect', establish);
    };
  }, [watchCode, createRoom]);

  const act = useCallback(
    async (type, args = {}) => {
      const result = await emit('action', { type, ...args });
      if (!result.ok) showNotice(result.error);
      return result;
    },
    [showNotice],
  );

  const newRoom = useCallback(() => {
    clearSession('tv');
    createRoom();
  }, [createRoom]);

  const origin = window.location.origin;
  const joinUrl = state ? `${origin}/play?room=${state.code}` : origin;
  const joinLabel = `${window.location.host}/play`;

  return (
    <>
      {state ? (
        <TvScreen state={state} role={watchCode ? 'watch' : 'tv'} act={act} joinUrl={joinUrl} joinLabel={joinLabel} onNewRoom={newRoom} />
      ) : (
        <main className="center-screen">
          <h1 className="wordmark">Meme Night</h1>
          <p className="tv-hint">{fatal ?? (connection.failed ? null : 'Setting up a room…')}</p>
        </main>
      )}
      <ConnectionNotice connection={connection} />
      <Notice message={notice} />
      {!watchCode && !IN_TV_APP && <FullscreenButton />}
    </>
  );
}

function FullscreenButton() {
  const [full, setFull] = useState(Boolean(document.fullscreenElement));
  useEffect(() => {
    const update = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return (
    <button
      type="button"
      className="fullscreen-toggle"
      onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
    >
      {full ? 'Exit full screen' : 'Full screen'}
    </button>
  );
}
