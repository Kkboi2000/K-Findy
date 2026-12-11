/** Resolve once an image file has downloaded (so a picture appears whole, not in pieces). */
export const preload = (src: string) =>
  new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = reject;
    img.src = src;
  });
