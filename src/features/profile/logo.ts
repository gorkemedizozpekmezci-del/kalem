import { MAX_LOGO_DATA_URL_LENGTH } from '../../domain/quote';

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** Enough for a sharp 65 mm wide print at 300 dpi. */
const MAX_WIDTH = 800;
const MAX_HEIGHT = 400;
const SHRINK_STEP = 0.7;

export interface Size {
  width: number;
  height: number;
}

/** Scales down to fit, keeping the aspect ratio. Never scales up. */
export function fitWithin({ width, height }: Size, max: Size): Size {
  const scale = Math.min(1, max.width / width, max.height / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** The next size to try when an encoded image is too large. */
export function shrink(size: Size): Size {
  const smaller = fitWithin(size, {
    width: size.width * SHRINK_STEP,
    height: size.height * SHRINK_STEP,
  });
  if (smaller.width === size.width && smaller.height === size.height) {
    throw new Error('The image cannot be made small enough');
  }
  return smaller;
}

function encode(image: ImageBitmap, { width, height }: Size, type: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL(type, 0.9);
}

/**
 * Turns an uploaded image into a small data URL that fits the storage limit. Re-encoding also
 * drops metadata such as the location of a photo. PNG is preferred because it is lossless; WebP
 * takes over for photo-like logos. Both keep transparency.
 */
export async function prepareLogo(file: Blob): Promise<string> {
  if (!LOGO_TYPES.includes(file.type)) throw new Error('Unsupported image type');
  const image = await createImageBitmap(file);
  try {
    let size = fitWithin(image, { width: MAX_WIDTH, height: MAX_HEIGHT });
    for (;;) {
      for (const type of ['image/png', 'image/webp']) {
        const url = encode(image, size, type);
        // Browsers without a WebP encoder return PNG instead, which is just as valid here.
        if (url.length <= MAX_LOGO_DATA_URL_LENGTH) return url;
      }
      size = shrink(size);
    }
  } finally {
    image.close();
  }
}
