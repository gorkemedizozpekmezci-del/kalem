/** HTML that is known to be safe, as opposed to a string, which never is. */
export class SafeHtml {
  constructor(readonly value: string) {}
}

type Child = string | number | SafeHtml | false | null | undefined | readonly Child[];

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? '');

function toHtml(child: Child): string {
  if (child instanceof SafeHtml) return child.value;
  if (typeof child === 'object' && child !== null) return child.map(toHtml).join('');
  return child === false || child === null || child === undefined ? '' : escape(String(child));
}

/** Escapes every value that is put in. Attributes have to be written with quotes. */
export function html(parts: TemplateStringsArray, ...children: Child[]): SafeHtml {
  return new SafeHtml(
    parts
      .map((part, index) => part + (index < children.length ? toHtml(children[index]) : ''))
      .join(''),
  );
}

/** JSON for a script element: without `<`, no content can end the element or open a comment. */
export const safeJson = (data: unknown) =>
  new SafeHtml(JSON.stringify(data).replace(/</g, '\\u003c'));
