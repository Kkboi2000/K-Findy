import { PLAN_VERSION, type Photo, type PhotoFiles } from '../engine';
import data from './photos.json';

/** The photo library: Krit's scenes, each with checked, ready-made differences. */
export const PHOTOS = data as Photo[];

export const filesFor = (p: Photo): PhotoFiles => ({
  photo: `${import.meta.env.BASE_URL}photos/${p.id}.webp`,
  edits: `${import.meta.env.BASE_URL}photos/${p.id}-edits.webp`,
});

export const photoById = (id: string) => PHOTOS.find((p) => p.id === id);

/** FNV-1a: a short, stable fingerprint of a string. */
function fingerprint(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/**
 * Which photo set and difference planner this app has. Players in a team room must match,
 * so a seed means the same differences on every device.
 */
export const SET_VERSION = `p${PLAN_VERSION}-${PHOTOS.length}-${fingerprint(JSON.stringify(PHOTOS))}`;
