import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConnectionNotice, Notice, useNotice } from '../components/Notice';
import { emit, getSocket, useConnection } from '../lib/socket';
import { clearSession, loadName, loadSession, saveName, saveSession } from '../lib/session';
import { useSurface } from '../lib/surface';
import { PhoneScreen } from '../screens/PhoneScreen';

export default function PlayPage() {
  useSurface('phone');
  const [params, setParams] = useSearchParams();
  const urlCode = (params.get('room') ?? '').trim().toUpperCase();
  const [state, setState] = useState(null);
  const [checking, setChecking] = useState(true);
  const [joinError, setJoinError] = useState(null);
  const [notice, showNotice] = useNotice();
  const connection = useConnection();

  useEffect(() => {
    const socket = getSocket();
    const establish = async () => {
      const saved = loadSession('player');
      if (!saved || (urlCode && saved.code !== urlCode)) {
        setChecking(false);
        return;
      }
      const resumed = await emit('player:resume', { code: saved.code, token: saved.token });
      if (resumed.ok) {
        setState(resumed.state);
      } else {
        clearSession('player');
        setState(null);
        setJoinError(resumed.error);
      }
      setChecking(false);
    };
    const onKicked = ({ message }) => {
      clearSession('player');
      setState(null);
      setJoinError(message);
    };
    socket.on('state', setState);
    socket.on('kicked', onKicked);
    socket.on('connect', establish);
    if (socket.connected) establish();
    return () => {
      socket.off('state', setState);
      socket.off('kicked', onKicked);
      socket.off('connect', establish);
    };
  }, [urlCode]);

  const join = async (code, name) => {
    setJoinError(null);
    const joined = await emit('player:join', { code, name });
    if (!joined.ok) return setJoinError(joined.error);
    saveSession('player', { code: joined.code, token: joined.token });
    saveName(name.trim());
    setState(joined.state);
    if (urlCode !== joined.code) setParams({ room: joined.code }, { replace: true });
  };

  const act = useCallback(
    async (type, args = {}) => {
      const result = await emit('action', { type, ...args });
      if (!result.ok) showNotice(result.error);
      return result;
    },
    [showNotice],
  );

  const leave = async () => {
    await act('leave');
    clearSession('player');
    setState(null);
  };

  return (
    <>
      {state?.me ? (
        <PhoneScreen state={state} act={act} onLeave={leave} />
      ) : (
        <JoinForm initialCode={urlCode} error={joinError} onJoin={join} disabled={checking || !connection.connected} />
      )}
      <ConnectionNotice connection={connection} />
      <Notice message={notice} />
    </>
  );
}

function JoinForm({ initialCode, error, onJoin, disabled }) {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState(loadName);
  const [busy, setBusy] = useState(false);
  useEffect(() => setCode(initialCode), [initialCode]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    await onJoin(code, name);
    setBusy(false);
  };

  return (
    <main className="phone join">
      <h1 className="wordmark is-small">Meme Night</h1>
      <form className="join-form" onSubmit={submit}>
        <label className="field">
          <span className="field-label">Room code</span>
          <input
            className="code-input"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 4))}
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck="false"
            placeholder="ABCD"
            required
            minLength={4}
          />
        </label>
        <label className="field">
          <span className="field-label">Your name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={16}
            autoComplete="nickname"
            placeholder="What should we call you?"
            required
          />
        </label>
        {error && <p className="field-error">{error}</p>}
        <button type="submit" className="btn btn-block" disabled={disabled || busy || code.length !== 4 || !name.trim()}>
          {busy ? 'Joining…' : 'Join game'}
        </button>
      </form>
      <p className="join-alt">
        Hosting on this device? <Link to="/tv">Open the TV screen</Link>
      </p>
    </main>
  );
}
