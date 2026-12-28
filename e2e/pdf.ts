import type { Page } from '@playwright/test';
import { getDocument, OPS, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { StructTreeContent, StructTreeNode } from 'pdfjs-dist/types/src/display/api';

/** One visible character; `y` counts from the top of its page. All values are in CSS pixels. */
export interface PdfChar {
  char: string;
  /** Start of the text run; characters inside a run have no position of their own. */
  runX: number | null;
  baseline: number;
}
export interface DomChar {
  char: string;
  left: number;
  top: number;
  bottom: number;
}

const PX_PER_POINT = 96 / 72;
const isVisible = (char: string) => /\S/u.test(char);

export async function readPdf(data: Buffer) {
  const task = getDocument({ data: new Uint8Array(data), verbosity: 0 });
  const pdf = await task.promise;
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const { width, height } = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    const chars = items.flatMap((item): PdfChar[] => {
      if (!('str' in item)) return [];
      const [, , , , x, y] = item.transform as number[];
      return item.str
        .normalize('NFKC')
        .split('')
        .filter(isVisible)
        .map((char, index) => ({
          char,
          runX: index === 0 ? (x ?? 0) * PX_PER_POINT : null,
          baseline: (height - (y ?? 0)) * PX_PER_POINT,
        }));
    });
    pages.push({
      size: [Math.round((width / 72) * 25.4), Math.round((height / 72) * 25.4)],
      chars,
      text: chars.map(({ char }) => char).join(''),
    });
  }
  const info = (await pdf.getMetadata()).info as { Title?: string };
  await task.destroy();
  return { title: info.Title, pages };
}

/** Where the images of every page are, in CSS pixels from its top left corner. */
export async function readImages(data: Buffer) {
  const task = getDocument({ data: new Uint8Array(data), verbosity: 0 });
  const pdf = await task.promise;
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const { height } = page.getViewport({ scale: 1 });
    const { fnArray, argsArray } = await page.getOperatorList();
    const images = [];
    const saved: number[][] = [];
    let matrix = [1, 0, 0, 1, 0, 0];
    for (const [index, operation] of fnArray.entries()) {
      if (operation === OPS.save) saved.push(matrix);
      else if (operation === OPS.restore) matrix = saved.pop() ?? matrix;
      else if (operation === OPS.transform) {
        matrix = Util.transform(matrix, argsArray[index] as number[]) as number[];
      } else if (operation === OPS.paintImageXObject || operation === OPS.paintInlineImageXObject) {
        const [a = 0, , , d = 0, x = 0, y = 0] = matrix;
        const [top, bottom] = [height - Math.max(y, y + d), height - Math.min(y, y + d)];
        images.push({
          left: Math.min(x, x + a) * PX_PER_POINT,
          top: top * PX_PER_POINT,
          bottom: bottom * PX_PER_POINT,
        });
      }
    }
    pages.push(images);
  }
  await task.destroy();
  return pages;
}

/** The characters of every page in the on-screen preview, at the size they have on paper. */
export async function readPreview(page: Page): Promise<DomChar[][]> {
  return page.locator('section .doc-page').evaluateAll((pages) =>
    pages.map((element) => {
      const origin = element.getBoundingClientRect();
      const scale = origin.width / ((210 * 96) / 25.4);
      const chars = [];
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? '';
        for (let index = 0; index < text.length; index++) {
          const char = text.charAt(index);
          if (!/\S/u.test(char)) continue;
          range.setStart(node, index);
          range.setEnd(node, index + 1);
          const rect = range.getBoundingClientRect();
          chars.push({
            char,
            left: (rect.left - origin.left) / scale,
            top: (rect.top - origin.top) / scale,
            bottom: (rect.bottom - origin.top) / scale,
          });
        }
      }
      return chars;
    }),
  );
}

/** A part of a tagged PDF, as a screen reader is told about it. */
export interface PdfTag {
  role: string;
  text: string;
  alt?: string;
  children: PdfTag[];
}

const everyTag = (tag: PdfTag): PdfTag[] => [tag, ...tag.children.flatMap(everyTag)];

/** The structure of a PDF that was made with tags. Elements without a meaning are left out. */
export async function readTags(data: Buffer) {
  const task = getDocument({ data: new Uint8Array(data), verbosity: 0 });
  const pdf = await task.promise;
  const pages: PdfTag[] = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const texts = new Map<string, string>();
    const open: (string | undefined)[] = [];
    for (const item of (await page.getTextContent({ includeMarkedContent: true })).items) {
      if ('str' in item) {
        // Joined letters, such as “fi” in some fonts, are a part of their own without an id.
        const id = open.findLast(Boolean);
        if (id) texts.set(id, (texts.get(id) ?? '') + item.str);
      } else if (item.type === 'endMarkedContent') open.pop();
      else open.push(item.id);
    }
    const convert = (node: StructTreeNode | StructTreeContent): PdfTag[] => {
      if (!('children' in node)) {
        return [{ role: '', text: texts.get(node.id) ?? '', children: [] }];
      }
      const inner = node.children.flatMap(convert);
      const text = inner
        .map((child) => child.text)
        .join('')
        .trim();
      const children = inner.filter(({ role }) => role !== '');
      const alt = (node as { alt?: string }).alt;
      if (node.role === 'NonStruct' && alt === undefined) return inner;
      return [{ role: node.role, text, children, ...(alt !== undefined && { alt }) }];
    };
    const tree = await page.getStructTree();
    pages.push({ role: 'Page', text: '', children: convert(tree).filter(({ role }) => role) });
  }
  const info = (await pdf.getMetadata()).info as { Title?: string; Language?: string };
  await task.destroy();
  return { title: info.Title, language: info.Language, pages: pages.map(everyTag) };
}
