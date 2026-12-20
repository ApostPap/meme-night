export const APP_NAME = 'Meme Night';

const configured = import.meta.env.VITE_SERVER_URL?.trim();

/** False on a production build made without VITE_SERVER_URL: it can't know where the mini PC is. */
export const SERVER_CONFIGURED = Boolean(configured) || import.meta.env.DEV;

/**
 * The game server on the mini PC. In production this is the Cloudflare Tunnel hostname,
 * set as VITE_SERVER_URL on Vercel. Locally it falls back to port 3001 on the same host,
 * which also works for phones on the same Wi-Fi hitting http://<laptop-ip>:5173.
 */
export const SERVER_URL = (configured || `${window.location.protocol}//${window.location.hostname}:3001`).replace(
  /\/+$/,
  '',
);

/** Photo paths from the server are relative ("/images/..."); fixtures may use full URLs. */
export const imageUrl = (path) => {
  if (!path) return '';
  return /^(https?:|data:|blob:)/.test(path) ? path : `${SERVER_URL}${path}`;
};
