import { useEffect } from 'react';

/** True inside the Android TV app, which tags its WebView's user agent. */
export const IN_TV_APP = /MemeNightTV/.test(navigator.userAgent);

const FOCUSABLE = 'button:not(:disabled), a[href], select:not(:disabled), input:not([type="hidden"]):not(:disabled), textarea, [tabindex]:not([tabindex="-1"])';

const DIRECTIONS = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

function visible(element) {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
}

function center(rect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** The focusable element nearest to `from` in a direction, favouring ones in line with it. */
function nearest(from, [dx, dy], candidates) {
  const a = center(from.getBoundingClientRect());
  let best = null;
  let bestScore = Infinity;
  for (const element of candidates) {
    if (element === from) continue;
    const b = center(element.getBoundingClientRect());
    const along = (b.x - a.x) * dx + (b.y - a.y) * dy;
    if (along <= 1) continue; // not in that direction
    const across = Math.abs((b.x - a.x) * dy) + Math.abs((b.y - a.y) * dx);
    const score = along + across * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = element;
    }
  }
  return best;
}

/**
 * Arrow-key focus movement for TV remotes (D-pad). Enter presses the focused control.
 * TV browsers and WebViews don't reliably move focus between buttons on their own.
 */
export function useRemoteNavigation() {
  useEffect(() => {
    const onKeyDown = (event) => {
      const direction = DIRECTIONS[event.key];
      const current = document.activeElement;

      if (event.key === 'Enter' && current?.matches?.('input[type="radio"], input[type="checkbox"]')) {
        event.preventDefault();
        current.click();
        return;
      }
      if (!direction) return;
      if (current?.matches?.('textarea, input:not([type="radio"]):not([type="checkbox"])')) return;

      const candidates = [...document.querySelectorAll(FOCUSABLE)].filter(visible);
      if (candidates.length === 0) return;
      event.preventDefault();

      const target =
        current && current !== document.body && candidates.includes(current)
          ? nearest(current, direction, candidates)
          : document.querySelector('.btn:not(:disabled)') ?? candidates[0];
      if (!target) return;
      target.focus({ focusVisible: true });
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
