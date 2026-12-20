// Remembers this device's seat, so a refresh, a locked phone or a Wi-Fi blip doesn't cost it.
const KEYS = {
  tv: 'meme-night:tv',
  player: 'meme-night:player',
  name: 'meme-night:name',
  deckPassword: 'meme-night:deck-password',
};
const MAX_AGE = 12 * 60 * 60 * 1000;

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // private mode or blocked storage: rejoining is a convenience, not a requirement
  }
}

function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

export function loadSession(role) {
  try {
    const session = JSON.parse(read(KEYS[role]));
    if (!session || Date.now() - session.savedAt > MAX_AGE) return null;
    return session;
  } catch {
    return null;
  }
}

export const saveSession = (role, data) => write(KEYS[role], JSON.stringify({ ...data, savedAt: Date.now() }));
export const clearSession = (role) => write(KEYS[role], null);

export const loadName = () => read(KEYS.name) ?? '';
export const saveName = (name) => write(KEYS.name, name);

export const loadDeckPassword = () => read(KEYS.deckPassword) ?? '';
export const saveDeckPassword = (password) => write(KEYS.deckPassword, password || null);
