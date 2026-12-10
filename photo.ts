/**
 * A photo comes with ready-made differences, prepared once by tools/photo-hunt.
 * Each object in the photo has up to three versions: missing, a different colour,
 * and an obviously different size. A version is a small patch, packed into one
 * "edits" sheet per photo. Laying patches over the photo makes the changed picture,
 * and each patch's answer box is exact.
 */
export type EditKind = 'remove' | 'recolor' | 'resize';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Quad = [number, number, number, number];

export interface Variant {
  kind: EditKind;
  /** Answer box in photo pixels. */
  box: Quad;
  /** Where the patch goes on the photo. */
  at: Quad;
  /** Top-left of the patch inside the edits sheet. */
  from: [number, number];
}

export interface PhotoObject {
  id: string;
  variants: Variant[];
}

export interface Photo {
  id: string;
  title: string;
  width: number;
  height: number;
  /** Size of the edits sheet. */
  atlas: [number, number];
  objects: PhotoObject[];
}

export const rectOf = ([x, y, w, h]: Quad): Rect => ({ x, y, w, h });
