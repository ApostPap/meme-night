import { useSecondsLeft } from '../lib/clock';

export function Countdown({ deadline, className = '' }) {
  const seconds = useSecondsLeft(deadline);
  if (seconds === null) return null;
  const text = seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : String(seconds);
  return (
    <span className={`countdown ${seconds <= 10 ? 'is-urgent' : ''} ${className}`} role="timer" aria-label={`${seconds} seconds left`}>
      {text}
    </span>
  );
}
