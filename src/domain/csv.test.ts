import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  amountCell,
  CSV_FORMATS,
  EMPTY_CELL,
  identifierCell,
  numberCell,
  textCell,
  toCsv,
  type Cell,
  type CsvFormat,
} from './csv';

const FORMATS = Object.keys(CSV_FORMATS) as CsvFormat[];
const line = (cells: Cell[], format: CsvFormat = 'excelTr') => toCsv([cells], format).slice(1, -2);

/** An independent reader that follows RFC 4180 to the letter. */
function read(csv: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 1;
  while (at < csv.length) {
    let value = '';
    if (csv[at] === '"') {
      for (at++; csv[at] !== '"' || csv[at + 1] === '"'; at++) {
        if (at >= csv.length) throw new Error('Unclosed quotes');
        if (csv[at] === '"') at++;
        value += csv[at] ?? '';
      }
      at++;
    } else {
      while (at < csv.length && csv[at] !== separator && csv[at] !== '\r') value += csv[at++] ?? '';
      if (/["\n]/.test(value)) throw new Error('Should be in quotes');
    }
    row.push(value);
    if (csv[at] === separator) at++;
    else if (csv.slice(at, at + 2) === '\r\n') {
      at += 2;
      rows.push(row);
      row = [];
    } else throw new Error(`Unexpected ${JSON.stringify(csv[at])}`);
  }
  return rows;
}

/** What a spreadsheet does with the start of a cell, at its most generous. */
const looksLikeFormula = (text: string) =>
  /^[=+\-@\t\r\n]/.test(text.normalize('NFKC').replace(/^[ \u00A0\u200B\u3000\uFEFF]+/, ''));

/** Full of what makes trouble. */
const tricky = fc
  .array(
    fc.oneof(
      fc.constantFrom('=', '+', '-', '@', '＝', '＋', '－', '＠', '\t', '\r', '\n', ' ', '\u00A0'),
      fc.constantFrom('\u200B', '\u3000', '\uFEFF', '"', ',', ';', "'", 'ş', '1', '€', '😀'),
      fc.string({ unit: 'binary', maxLength: 3 }),
    ),
    { maxLength: 8 },
  )
  .map((parts) => parts.join(''));

describe('a CSV file', () => {
  it('starts with a byte order mark and ends every line the way Excel does', () => {
    const rows = [
      [textCell('Müşteri'), textCell('Tutar')],
      [textCell('Işık'), amountCell(1_234_56)],
    ];
    expect(toCsv(rows, 'excelTr')).toBe('\uFEFFMüşteri;Tutar\r\nIşık;1234,56\r\n');
    expect(toCsv(rows, 'international')).toBe('\uFEFFMüşteri,Tutar\r\nIşık,1234.56\r\n');
  });

  it('quotes what would be split, in both formats alike', () => {
    for (const format of FORMATS) {
      expect(line([textCell('a;b')], format)).toBe('"a;b"');
      expect(line([textCell('a,b')], format)).toBe('"a,b"');
      expect(line([textCell('12" "x"')], format)).toBe('"12"" ""x"""');
      expect(line([textCell('a\nb')], format)).toBe('"a\nb"');
    }
  });

  it.each([
    ['=1+1', "'=1+1"],
    ['+90 212', "'+90 212"],
    ['-20% kampanya', "'-20% kampanya"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['  =1+1', "'  =1+1"],
    ['\u00A0\u200B=1+1', "'\u00A0\u200B=1+1"],
    ['＝1+1', "'＝1+1"],
    ['－1', "'－1"],
    ['\t=1+1', '"\'\t=1+1"'],
    ['\r=1+1', '"\'\r=1+1"'],
    ['\nx', '"\'\nx"'],
    ['Web - Tasarım', 'Web - Tasarım'],
    ['a=b', 'a=b'],
  ])('makes no formula of the text %j', (text, expected) => {
    expect(line([textCell(text)])).toBe(expected);
  });

  it('leaves numbers alone, also negative ones', () => {
    const cells = [-1_234_56, -5, 0, -0, 7].map(amountCell);
    expect(line(cells)).toBe('-1234,56;-0,05;0,00;0,00;0,07');
    expect(line([numberCell(-3, 0), numberCell(12_500, 3), EMPTY_CELL], 'international')).toBe(
      '-3,12.500,',
    );
  });

  it('keeps every digit of a tax number', () => {
    expect(
      ['0123456789', '1234567890', '12345678901', '123456789012', '12E4567', 'DE123', '', '0'].map(
        (text) => line([identifierCell(text)]),
      ),
    ).toEqual([
      ...["'0123456789", '1234567890', '12345678901', "'123456789012", "'12E4567", 'DE123'],
      ...['', '0'],
    ]);
  });

  it('gives back every text, with nothing but the protection added', () => {
    return fc.assert(
      fc.property(
        fc.array(fc.array(tricky, { minLength: 2, maxLength: 4 }), { minLength: 1, maxLength: 4 }),
        fc.constantFrom(...FORMATS),
        (texts, format) => {
          const csv = toCsv(
            texts.map((row) => row.map(textCell)),
            format,
          );
          const cells = read(csv, CSV_FORMATS[format].separator);
          expect(cells.map((row) => row.length)).toEqual(texts.map((row) => row.length));
          cells.flat().forEach((cell, index) => {
            const text = texts.flat()[index] ?? '';
            expect([text, `'${text}`]).toContain(cell);
            expect(looksLikeFormula(cell)).toBe(false);
          });
        },
      ),
      { numRuns: 500 },
    );
  });

  it('writes every number so that it is read back as the same one', () => {
    return fc.assert(
      fc.property(
        fc.maxSafeInteger(),
        fc.integer({ min: 0, max: 3 }),
        fc.constantFrom(...FORMATS),
        (value, digits, format) => {
          const text = line([numberCell(value, digits)], format);
          const { decimal } = CSV_FORMATS[format];
          expect(text).toMatch(/^-?\d+([.,]\d+)?$/);
          expect(text.split(decimal)[1]?.length ?? 0).toBe(digits);
          expect(BigInt(text.replace(decimal, ''))).toBe(BigInt(value));
        },
      ),
    );
  });
});
