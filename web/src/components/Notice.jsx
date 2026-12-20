import { useCallback, useEffect, useRef, useState } from 'react';
import { SERVER_CONFIGURED, SERVER_URL } from '../lib/config';

/** A short-lived message for rejected actions ("You already voted this round."). */
export function useNotice(duration = 4000) {
  const [message, setMessage] = useState(null);
  const timer = useRef(null);
  const show = useCallback(
    (text) => {
      setMessage(text);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setMessage(null), duration);
    },
    [duration],
  );
  useEffect(() => () => clearTimeout(timer.current), []);
  return [message, show];
}

export function Notice({ message }) {
  return (
    <div className="notice" role="status" aria-live="polite">
      {message && <p>{message}</p>}
    </div>
  );
}

/** Shown while the socket is down. Stays quiet for the first second to ride out blips. */
export function ConnectionNotice({ connection }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (connection.connected) return setVisible(false);
    const timer = setTimeout(() => setVisible(true), 1200);
    return () => clearTimeout(timer);
  }, [connection.connected]);
  if (!visible) return null;
  return (
    <div className="connection-notice" role="alert">
      {!SERVER_CONFIGURED
        ? 'This site has no game server set yet. Add VITE_SERVER_URL in Vercel and redeploy.'
        : connection.failed
          ? `Can't reach the game server at ${SERVER_URL}. Retrying…`
          : 'Reconnecting…'}
    </div>
  );
}
