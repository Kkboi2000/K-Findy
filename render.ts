import type { Hunt } from './plan';
import type { Photo, Rect } from './photo';

export type Side = 'left' | 'right';

export interface PhotoFiles {
  photo: string;
  edits: string;
}

/**
 * One side of a hunt as SVG: the photo, plus (on the right) each changed object's patch,
 * cut from the edits sheet with a nested viewBox. Answers line up by construction.
 */
export function renderPhoto(photo: Photo, files: PhotoFiles, hunt: Hunt | null, side: Side, view?: Rect): string {
  const vb = view ?? { x: 0, y: 0, w: photo.width, h: photo.height };
  let patches = '';
  if (hunt && side === 'right') {
    for (const c of hunt.changes) {
      const v = photo.objects.find((o) => o.id === c.objectId)?.variants[c.variant];
      if (!v) continue;
      const [x, y, w, h] = v.at;
      patches +=
        `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${v.from[0]} ${v.from[1]} ${w} ${h}">` +
        `<image href="${files.edits}" width="${photo.atlas[0]}" height="${photo.atlas[1]}"/></svg>`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">` +
    `<image href="${files.photo}" width="${photo.width}" height="${photo.height}"/>${patches}</svg>`
  );
}
