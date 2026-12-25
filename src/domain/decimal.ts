/**
 * Reads a number the way people type it, as an integer scaled by `10^digits`.
 *
 * Comma and dot both work as the decimal separator, and grouped numbers can be pasted:
 * `1500,5`, `1500.5`, `1.500,50` and `1,500.50` are all understood. A lone separator followed by
 * three digits is a thousands separator when the field has no third decimal: `1.500` is 1500 as a
 * price, but 1.5 as a quantity.
 *
 * Returns `null` for anything else, including more decimals than the field can store.
 */
export function parseDecimal(text: string, digits: number): number | null {
  const compact = text.replace(/\s/g, '');
  if (!/^[\d.,]+$/.test(compact) || !/\d/.test(compact)) return null;

  const separators = compact.match(/[.,]/g) ?? [];
  const last = separators.at(-1);
  let integer = compact;
  let fraction = '';

  if (last !== undefined) {
    const isGrouped = /^[1-9]\d{0,2}([.,]\d{3})+$/;
    const usesOneSymbol = separators.every((separator) => separator === last);
    const isGroupingOnly =
      usesOneSymbol && isGrouped.test(compact) && (separators.length > 1 || digits < 3);

    if (!isGroupingOnly) {
      const position = compact.lastIndexOf(last);
      integer = compact.slice(0, position);
      fraction = compact.slice(position + 1);
      if (integer.includes(last)) return null;
      if (/[.,]/.test(integer) && !isGrouped.test(integer)) return null;
    }
  }

  const significant = fraction.replace(/0+$/, '');
  if (significant.length > digits) return null;
  const scaled = Number(integer.replace(/[.,]/g, '') + significant.padEnd(digits, '0'));
  return Number.isSafeInteger(scaled) ? scaled : null;
}

/** The inverse, for editing: no grouping and no superfluous zeros. */
export function toDecimalText(scaled: number, digits: number, separator: ',' | '.'): string {
  const padded = String(scaled).padStart(digits + 1, '0');
  const integer = padded.slice(0, padded.length - digits);
  const fraction = padded.slice(padded.length - digits).replace(/0+$/, '');
  return fraction ? `${integer}${separator}${fraction}` : integer;
}
