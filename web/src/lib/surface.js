import { useEffect } from 'react';

/** Tags <html> with the current surface so the TV can scale type to the viewport (10-foot UI). */
export function useSurface(surface) {
  useEffect(() => {
    document.documentElement.dataset.surface = surface;
    return () => {
      delete document.documentElement.dataset.surface;
    };
  }, [surface]);
}
