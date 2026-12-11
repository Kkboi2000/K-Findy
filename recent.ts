/** Photos played lately, so the next game shows different ones. Kept on this device only. */
const KEY = 'kfindy:recent:v1';
const KEEP = 12;

export function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function rememberPlayed(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...ids, ...readRecent().filter((r) => !ids.includes(r))].slice(0, KEEP)));
  } catch {
    /* storage unavailable: games are still random */
  }
}

/** Little preferences, like the team circle colour. */
export function readPref(key: string, fallback: string) {
  try {
    return localStorage.getItem(`kfindy:pref:${key}`) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writePref(key: string, value: string) {
  try {
    localStorage.setItem(`kfindy:pref:${key}`, value);
  } catch {
    /* not saved */
  }
}

/** The last team room on this device, so a reload or a closed tab can go straight back. */
export interface SavedRoom {
  id: string;
  code: string;
}
const ROOM_KEY = 'kfindy:room:v1';

export function readSavedRoom(): SavedRoom | null {
  try {
    const v = JSON.parse(localStorage.getItem(ROOM_KEY) ?? 'null');
    return v && typeof v.id === 'string' && typeof v.code === 'string' ? v : null;
  } catch {
    return null;
  }
}

export function saveRoom(room: SavedRoom) {
  try {
    localStorage.setItem(ROOM_KEY, JSON.stringify(room));
  } catch {
    /* storage unavailable */
  }
}

export function forgetRoom(id?: string) {
  try {
    if (!id || readSavedRoom()?.id === id) localStorage.removeItem(ROOM_KEY);
  } catch {
    /* storage unavailable */
  }
}
