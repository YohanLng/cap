import { useEffect, useState } from 'react';
import { useMedia } from '../lib/useMedia';

export const REDUIT = '(prefers-reduced-motion: reduce)';
export const FRAME_MS = 500;

/** Numéro d'image partagé par tout le bureau : un seul timer ; figé si l'utilisateur réduit les animations. */
export function useFrame(): number {
  const reduit = useMedia(REDUIT);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (reduit) {
      setFrame(0);
      return;
    }
    const id = setInterval(() => document.visibilityState === 'visible' && setFrame((f) => (f + 1) % 1000), FRAME_MS);
    return () => clearInterval(id);
  }, [reduit]);
  return frame;
}
