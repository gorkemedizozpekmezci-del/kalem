/**
 * Folds text for searching: ignores case, accents and the dotted/dotless i, whatever the interface
 * language is. Plain `toLowerCase` turns "İnci" into something that does not contain "inci".
 */
export function foldForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ı', 'i');
}
