import { useEffect, useState } from 'react';

// Difference between the server's clock and this device's, so every screen shows the same countdown.
let offset = 0;

export function setServerTime(serverNow) {
  if (typeof serverNow === 'number') offset = serverNow - Date.now();
}

/** Whole seconds left until a server timestamp, or null when there's no deadline. */
export function useSecondsLeft(deadline) {
  const compute = () => (deadline ? Math.max(0, Math.ceil((deadline - (Date.now() + offset)) / 1000)) : null);
  const [seconds, setSeconds] = useState(compute);
  useEffect(() => {
    setSeconds(compute());
    if (!deadline) return undefined;
    const timer = setInterval(() => setSeconds(compute()), 250);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline]);
  return seconds;
}
