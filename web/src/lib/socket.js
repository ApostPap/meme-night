import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { setServerTime } from './clock';
import { SERVER_CONFIGURED, SERVER_URL } from './config';

let socket = null;

/** One shared connection per tab. Socket.IO reconnects on its own after drops. */
export function getSocket() {
  if (!socket) {
    socket = io(SERVER_URL, { reconnectionDelayMax: 4000, timeout: 8000, autoConnect: SERVER_CONFIGURED });
    socket.on('state', (state) => setServerTime(state.serverNow));
  }
  return socket;
}

/** Emits with an acknowledgement. Always resolves to { ok, error?, ...result }. */
export function emit(event, payload = {}) {
  return new Promise((resolve) => {
    getSocket()
      .timeout(8000)
      .emit(event, payload, (timeoutError, response) => {
        if (timeoutError) {
          resolve({ ok: false, error: "The game server didn't answer. Check your connection and try again." });
          return;
        }
        if (response?.state) setServerTime(response.state.serverNow);
        resolve(response);
      });
  });
}

/** { connected, failed }: failed turns true once a connection attempt has errored. */
export function useConnection() {
  const [status, setStatus] = useState(() => ({ connected: getSocket().connected, failed: false }));
  useEffect(() => {
    const s = getSocket();
    const onConnect = () => setStatus({ connected: true, failed: false });
    const onDisconnect = () => setStatus((prev) => ({ ...prev, connected: false }));
    const onError = () => setStatus({ connected: false, failed: true });
    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);
    s.on('connect_error', onError);
    return () => {
      s.off('connect', onConnect);
      s.off('disconnect', onDisconnect);
      s.off('connect_error', onError);
    };
  }, []);
  return status;
}
