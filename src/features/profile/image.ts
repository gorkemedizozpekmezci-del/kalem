import {
  MAX_LOGO_DATA_URL_LENGTH,
  MAX_SIGNATURE_DATA_URL_LENGTH,
  signatureDataUrlSchema,
} from '../../domain/quote';
import { boundsOf, drawStrokes, type Stroke } from './strokes';

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export interface Size {
  width: number;
  height: number;
}

interface Limits {
  max: Size;
  /** Of the data URL. */
  length: number;
}
/** Enough for a sharp 65 mm wide print at 300 dpi. */
const LOGO: Limits = { max: { width: 800, height: 400 }, length: MAX_LOGO_DATA_URL_LENGTH };
/** Higher, because a stamp may be as tall as it is wide. */
const SIGNATURE: Limits = {
  max: { width: 800, height: 500 },
  length: MAX_SIGNATURE_DATA_URL_LENGTH,
};

const SHRINK_STEP = 0.7;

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

type Draw = (context: CanvasRenderingContext2D, size: Size) => void;

function encode(draw: Draw, size: Size, type: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.imageSmoothingQuality = 'high';
  draw(context, size);
  return canvas.toDataURL(type, 0.9);
}

/** Tries the types in turn, and then a smaller size, until the result fits the storage limit. */
function encodeWithin(draw: Draw, start: Size, length: number, types: readonly string[]): string {
  let size = start;
  for (;;) {
    for (const type of types) {
      const url = encode(draw, size, type);
      if (url.length <= length) return url;
    }
    size = shrink(size);
  }
}

/**
 * Turns an uploaded image into a small data URL. Re-encoding also drops metadata such as the
 * location of a photo. PNG is preferred because it is lossless; WebP takes over for photos. Both
 * keep transparency. Browsers without a WebP encoder return PNG instead, so photos that have no
 * transparency to lose may become JPEG there.
 */
async function prepare(file: Blob, { max, length }: Limits): Promise<string> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('Unsupported image type');
  const image = await createImageBitmap(file);
  const types = ['image/png', 'image/webp', ...(file.type === 'image/jpeg' ? [file.type] : [])];
  try {
    return encodeWithin(
      (context, { width, height }) => {
        context.drawImage(image, 0, 0, width, height);
      },
      fitWithin(image, max),
      length,
      types,
    );
  } finally {
    image.close();
  }
}

export const prepareLogo = (file: Blob) => prepare(file, LOGO);

export const prepareSignature = async (file: Blob) =>
  signatureDataUrlSchema.unwrap().parse(await prepare(file, SIGNATURE));

/** What was drawn, without the empty space around it and with a transparent background. */
export function renderSignature(strokes: readonly Stroke[]): string | null {
  const bounds = boundsOf(strokes);
  if (!bounds) return null;
  // Lines stay sharp at any size, so this uses all the pixels there are.
  const { max } = SIGNATURE;
  const scale = Math.min(max.width / bounds.width, max.height / bounds.height);
  const size = { width: bounds.width * scale, height: bounds.height * scale };
  return signatureDataUrlSchema.unwrap().parse(
    encodeWithin(
      (context, { width }) => {
        context.scale(width / bounds.width, width / bounds.width);
        context.translate(-bounds.x, -bounds.y);
        drawStrokes(context, strokes);
      },
      fitWithin(size, max),
      SIGNATURE.length,
      ['image/png'],
    ),
  );
}
