type Rgb = [red: number, green: number, blue: number];

/** WCAG AA for normal text. */
const MIN_CONTRAST = 4.5;

function parseHex(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function contrastWithWhite(rgb: Rgb): number {
  const [red, green, blue] = rgb.map((channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 1.05 / (0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05);
}

/**
 * The accent color, darkened as far as needed to be readable as text on white paper. Colors that
 * are already dark enough are returned as they are.
 */
export function readableAccent(hex: string): string {
  let rgb = parseHex(hex);
  while (contrastWithWhite(rgb) < MIN_CONTRAST) {
    rgb = rgb.map((channel) => Math.floor(channel * 0.96)) as Rgb;
  }
  return `#${rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}
