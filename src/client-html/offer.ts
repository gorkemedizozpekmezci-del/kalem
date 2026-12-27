/** Everything a client can get, line by line. For the file and the presentation. */
import type { ClientLine, ClientQuote } from '../domain/client-quote';

export interface OfferedLine {
  line: ClientLine;
  sectionId: string;
  sectionTitle: string;
  /** Position in `FileData.lines`. */
  index: number;
  isOptional: boolean;
  isSelected: boolean;
  /** Positions of the packages that contain it. `null` in a quote without packages. */
  tiers: number[] | null;
}

/** In document order: of all packages, if the quote has any. */
export function offeredLines(quote: ClientQuote): OfferedLine[] {
  if (quote.packages) {
    const { lines, tiers } = quote.packages;
    return lines.map((line, index) => ({
      line,
      sectionId: line.sectionId,
      sectionTitle: line.sectionTitle,
      index,
      isOptional: line.inclusion !== 'included',
      isSelected: line.inclusion !== 'optional',
      tiers: tiers.flatMap(({ id }, tier) => (line.packageIds.includes(id) ? [tier] : [])),
    }));
  }
  const found = new Map([
    ...quote.sections.flatMap(({ id: sectionId, title: sectionTitle, lines }) =>
      lines.map((line) => [line.id, { line, sectionId, sectionTitle }] as const),
    ),
    ...quote.optionalLines.map(
      (line) =>
        [line.id, { line, sectionId: line.sectionId, sectionTitle: line.sectionTitle }] as const,
    ),
  ]);
  return quote.basis.lines.flatMap(({ id, isOptional, isSelected }, index) => {
    const entry = found.get(id);
    return entry ? [{ ...entry, index, isOptional, isSelected, tiers: null }] : [];
  });
}

export const isOfferedIn = ({ tiers }: OfferedLine, tier: number | null) =>
  tier === null || tiers === null || tiers.includes(tier);

export interface OfferedSection {
  id: string;
  title: string;
  lines: OfferedLine[];
}

/** The sections of the scope: only lines that are not optional. */
export function scopeSections(lines: readonly OfferedLine[]): OfferedSection[] {
  const included = lines.filter(({ isOptional }) => !isOptional);
  return [...Map.groupBy(included, ({ sectionId }) => sectionId)].map(([id, own]) => ({
    id,
    title: own[0]?.sectionTitle ?? '',
    lines: own,
  }));
}
