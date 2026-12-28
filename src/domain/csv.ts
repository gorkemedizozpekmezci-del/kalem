/**
 * Tables as CSV files that spreadsheets open with a double click.
 *
 * Text is never trusted: a spreadsheet runs a cell that starts with "=" as a formula, whoever wrote
 * it. Numbers are cells of their own kind, so that the protection does not touch a negative one.
 */

/** Excel takes the separators from the system, which for Turkish are a semicolon and a comma. */
export const CSV_FORMATS = {
  excelTr: { separator: ';', decimal: ',' },
  international: { separator: ',', decimal: '.' },
} as const;
export type CsvFormat = keyof typeof CSV_FORMATS;

export type Cell =
  | { kind: 'empty' }
  | { kind: 'text'; text: string }
  /** `value` is an integer, scaled by `10^digits`. */
  | { kind: 'number'; value: number; digits: number };

export const EMPTY_CELL: Cell = { kind: 'empty' };
export const textCell = (text: string): Cell => ({ kind: 'text', text });
export const numberCell = (value: number, digits: number): Cell => ({
  kind: 'number',
  value,
  digits,
});
/** Money, always with two decimals and without its currency, so that it can be added up. */
export const amountCell = (amount: number) => numberCell(amount, 2);

/** What a spreadsheet would turn into another number: 0123, more digits than it keeps, 12E5. */
const LOOKS_LIKE_ANOTHER_NUMBER = /^\s*(0\d+|\d{12,}|\d+e\d+)\s*$/i;
/** For tax numbers: they are made of digits, but are no amounts. */
export const identifierCell = (text: string): Cell =>
  textCell(LOOKS_LIKE_ANOTHER_NUMBER.test(text) ? `'${text}` : text);

/** Also after blanks and invisible characters, and in full width: some programs skip or fold them. */
const STARTS_FORMULA = /^[\s\p{Z}\p{C}]*[=+\-@＝＋－＠\t\r\n]/u;

const BYTE_ORDER_MARK = '\uFEFF';
const LINE_END = '\r\n';

function formatNumber(value: number, digits: number, decimal: string): string {
  const padded = String(Math.abs(value)).padStart(digits + 1, '0');
  const integer = padded.slice(0, padded.length - digits);
  const sign = value < 0 ? '-' : '';
  return digits === 0 ? `${sign}${integer}` : `${sign}${integer}${decimal}${padded.slice(-digits)}`;
}

/** RFC 4180, with every separator quoted that a program may split at. */
const quote = (text: string) =>
  /[",;\t\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;

export function toCsv(rows: readonly (readonly Cell[])[], format: CsvFormat): string {
  const { separator, decimal } = CSV_FORMATS[format];
  const write = (cell: Cell) => {
    switch (cell.kind) {
      case 'empty':
        return '';
      case 'text':
        return quote(STARTS_FORMULA.test(cell.text) ? `'${cell.text}` : cell.text);
      case 'number':
        return formatNumber(cell.value, cell.digits, decimal);
    }
  };
  // Without the mark, Excel reads the file in an old encoding and breaks "ş" and "ğ".
  return BYTE_ORDER_MARK + rows.map((row) => row.map(write).join(separator) + LINE_END).join('');
}
