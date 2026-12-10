import type { Photo, PhotoFiles } from '../engine';
import data from './photos.json';

/** The photo library: Krit's 21 scenes, each with checked, ready-made differences. */
export const PHOTOS = data as Photo[];

export const filesFor = (p: Photo): PhotoFiles => ({
  photo: `${import.meta.env.BASE_URL}photos/${p.id}.webp`,
  edits: `${import.meta.env.BASE_URL}photos/${p.id}-edits.webp`,
});

export const photoById = (id: string) => PHOTOS.find((p) => p.id === id);
